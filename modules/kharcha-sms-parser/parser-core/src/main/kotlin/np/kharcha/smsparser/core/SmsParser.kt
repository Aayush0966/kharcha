package np.kharcha.smsparser.core

/** Fixed labels for debug diagnostics; these never carry message data. */
enum class SmsRejectStage {
    EMPTY_SENDER, RESERVED_SENDER, NO_COMPLETED_PAYMENT_WORDING, NO_RECOGNIZED_AMOUNT,
}

/**
 * Turns one raw message into either a sanitized event or an ignore reason.
 *
 * Pipeline: normalize -> sender policy -> gates (OTP, failed, pending, promo,
 * non-financial) -> amounts -> template -> direction -> fields -> confidence.
 * Nothing in the result is a substring of the message except the masked
 * counterparty label and the last four characters of the reference.
 */
class SmsParser(
    private val registry: TemplateRegistry = TemplateRegistry(GenericTemplates.V1),
    private val fingerprinter: Fingerprinter,
) {
    fun parse(raw: RawSms, diagnose: ((SmsRejectStage) -> Unit)? = null): ParseOutcome {
        val sender = TextNormalizer.normalizeSender(raw.sender)
        if (sender.isEmpty()) {
            diagnose?.invoke(SmsRejectStage.EMPTY_SENDER)
            return ParseOutcome.Ignored(IgnoreReason.NOT_FINANCIAL)
        }
        if (Gates.isPersonalSender(sender)) return ParseOutcome.Ignored(IgnoreReason.PERSONAL_SENDER)

        val normalized = TextNormalizer.normalize(raw.body)
        Gates.check(normalized)?.let {
            if (it == IgnoreReason.NOT_FINANCIAL) diagnose?.invoke(SmsRejectStage.NO_COMPLETED_PAYMENT_WORDING)
            return ParseOutcome.Ignored(it)
        }

        val text = registry.normalizeSms(sender, normalized)
        val amounts = AmountExtractor.extract(text)
        if (amounts.isEmpty()) {
            diagnose?.invoke(SmsRejectStage.NO_RECOGNIZED_AMOUNT)
            return ParseOutcome.Ignored(IgnoreReason.NOT_FINANCIAL)
        }
        val txAmounts = amounts.filter { it.role == AmountRole.TRANSACTION }

        for (template in registry.candidatesFor(sender)) {
            if (!template.matches(text, amounts)) continue

            val signal = Extractors.direction(text)
            val direction = template.fixedDirection ?: signal?.direction ?: template.defaultDirection ?: continue
            val kind = template.kindFor(direction) ?: continue

            val primary = if (kind == EventKind.FEE) {
                amounts.firstOrNull { it.role == AmountRole.FEE } ?: txAmounts.firstOrNull()
            } else {
                txAmounts.firstOrNull()
            } ?: return ParseOutcome.Ignored(IgnoreReason.AMBIGUOUS)
            if (primary.currency != "NPR") return ParseOutcome.Ignored(IgnoreReason.UNSUPPORTED_CURRENCY)

            val fee = if (kind == EventKind.FEE) null else amounts.firstOrNull { it.role == AmountRole.FEE && it.currency == "NPR" }?.minor
            val balance = amounts.firstOrNull { it.role == AmountRole.BALANCE && it.currency == "NPR" }?.minor
            val reference = Extractors.reference(text)
            val accountHint = Extractors.accountHint(text)
            val counterparty = if (kind == EventKind.FEE) null else Extractors.counterparty(text, direction)

            var confidence = template.baseConfidence
            if (template.verified) confidence += 15
            if (signal?.strong == true) confidence += 15 else if (signal != null) confidence += 5
            if (reference != null) confidence += 10
            if (accountHint != null) confidence += 5
            if (balance != null) confidence += 5
            if (txAmounts.size > 1) confidence -= 15
            if (Gates.URL.containsMatchIn(text)) confidence -= 30

            val event = SanitizedEvent(
                parserVersion = PARSER_VERSION,
                templateId = template.id,
                templateVersion = template.version,
                contentFingerprint = fingerprinter.hmacHex("content\n$sender\n$normalized"),
                sender = sender,
                receivedAt = raw.receivedAtMillis,
                kind = kind,
                direction = direction,
                amountMinor = primary.minor,
                currency = "NPR",
                feeMinor = fee,
                balanceMinor = balance,
                accountHint = accountHint,
                referenceFingerprint = reference?.let { fingerprinter.hmacHex("reference\n$it") },
                referenceTail = reference?.takeLast(4),
                counterparty = counterparty,
                counterpartyHint = if (kind == EventKind.FEE) null else Extractors.counterpartyHint(text),
                channel = Extractors.channel(text),
                confidence = confidence.coerceIn(0, 100),
            )
            return ParseOutcome.Accepted(event)
        }
        return ParseOutcome.Ignored(IgnoreReason.AMBIGUOUS)
    }
}

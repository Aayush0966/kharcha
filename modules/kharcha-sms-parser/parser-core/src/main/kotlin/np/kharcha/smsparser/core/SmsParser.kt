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
 * Includes only validated fields, never the message body.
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
            val canonicalReference = reference?.uppercase()?.replace("-", "")
            val recipient = if (direction == Direction.DEBIT && kind != EventKind.FEE)
                Extractors.walletRecipient(text, sender) else null
            val phone = recipient?.takeIf { it.length == 10 && it.all(Char::isDigit) }
            val accountHint = Extractors.accountHint(text)
            // Remarks carry the IBFT reference and purpose; they are more
            // useful (and matchable) than a generic counterparty guess.
            val counterparty = if (kind == EventKind.FEE) null else Extractors.remarks(text)
                ?: Extractors.counterparty(text, direction)
                ?: if (recipient != null) Extractors.walletName(text) else null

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
                referenceFingerprint = canonicalReference?.let { fingerprinter.hmacHex("reference\n$it") },
                referenceTail = canonicalReference?.takeLast(4)?.takeIf { it.all(Char::isLetterOrDigit) },
                reference = reference,
                recipientPhone = phone,
                recipientFingerprint = phone?.let(fingerprinter::phoneFingerprint),
                counterparty = counterparty,
                counterpartyHint = recipient?.takeLast(4),
                channel = Extractors.channel(text),
                confidence = confidence.coerceIn(0, 100),
            )
            return ParseOutcome.Accepted(event)
        }
        return ParseOutcome.Ignored(IgnoreReason.AMBIGUOUS)
    }
}

package np.kharcha.smsparser.core

/** Fixed labels for debug diagnostics; these never carry message data. */
enum class SmsRejectStage {
    EMPTY_SENDER, RESERVED_SENDER, NO_COMPLETED_PAYMENT_WORDING, NO_RECOGNIZED_AMOUNT,
}

/**
 * Turns one raw message into either a sanitized event or an ignore reason.
 *
 * Pipeline: normalize -> sender policy -> gates (OTP, failed, pending, promo,
 * non-financial) -> the sender's own layouts ([MessageFormat]) -> generic
 * templates and extractors. Includes only validated fields, never the body.
 */
class SmsParser(
    private val fingerprinter: Fingerprinter,
    /** Exact layouts for a normalized sender, in the order to try them. */
    private val formatsFor: (sender: String) -> List<MessageFormat> = { emptyList() },
) {
    fun parse(raw: RawSms, diagnose: ((SmsRejectStage) -> Unit)? = null): ParseOutcome {
        val sender = TextNormalizer.normalizeSender(raw.sender)
        if (sender.isEmpty()) {
            diagnose?.invoke(SmsRejectStage.EMPTY_SENDER)
            return ParseOutcome.Ignored(IgnoreReason.NOT_FINANCIAL)
        }
        if (Gates.isPersonalSender(sender)) return ParseOutcome.Ignored(IgnoreReason.PERSONAL_SENDER)

        val text = TextNormalizer.normalize(raw.body)
        Gates.check(text)?.let {
            if (it == IgnoreReason.NOT_FINANCIAL) diagnose?.invoke(SmsRejectStage.NO_COMPLETED_PAYMENT_WORDING)
            return ParseOutcome.Ignored(it)
        }
        val message = Message(sender, text, raw.receivedAtMillis)

        for (format in formatsFor(sender)) {
            readFormat(format, message)?.let { return ParseOutcome.Accepted(it) }
        }

        val amounts = AmountExtractor.extract(text)
        if (amounts.isEmpty()) {
            diagnose?.invoke(SmsRejectStage.NO_RECOGNIZED_AMOUNT)
            return ParseOutcome.Ignored(IgnoreReason.NOT_FINANCIAL)
        }
        return readGeneric(message, amounts)
    }

    private class Message(val sender: String, val text: String, val receivedAt: Long)

    /** Reads only what the layout names. Null if it does not match or the amount is not a valid sum. */
    private fun readFormat(format: MessageFormat, m: Message): SanitizedEvent? {
        val fields = format.read(m.text) ?: return null
        val amount = fields[Field.AMOUNT]?.let(AmountExtractor::toMinor) ?: return null
        val remarks = fields[Field.REMARKS]
        // The whole "Remarks:" line is kept: its bank codes and reference let
        // the engine pair the two sides of a transfer.
        val label = fields[Field.PAYEE]?.let(Extractors::sanitizeLabel)
            ?: remarks?.let { Extractors.remarks(m.text) }
        return event(
            m,
            templateId = format.id,
            templateVersion = 1,
            kind = format.kind,
            direction = format.direction,
            amount = amount,
            fee = fields[Field.FEE]?.let(AmountExtractor::toMinor),
            balance = fields[Field.BALANCE]?.let(AmountExtractor::toMinor),
            accountHint = fields[Field.ACCOUNT]?.let(Extractors::lastDigits),
            reference = fields[Field.REFERENCE]?.takeIf { it.any(Char::isDigit) } ?: remarks?.let(Extractors::reference),
            recipient = fields[Field.PHONE]?.filter { it.isLetterOrDigit() || it in "*#•" }?.let { if (it.length == 13) it.removePrefix("977") else it },
            counterparty = label,
            channel = format.channel ?: Extractors.channel(m.text),
            confidence = FORMAT_CONFIDENCE,
        )
    }

    private fun readGeneric(m: Message, amounts: List<FoundAmount>): ParseOutcome {
        val text = m.text
        val txAmounts = amounts.filter { it.role == AmountRole.TRANSACTION }
        for (template in GenericTemplates.V1) {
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

            val balance = amounts.firstOrNull { it.role == AmountRole.BALANCE && it.currency == "NPR" }?.minor
            val reference = Extractors.reference(text)
            val recipient = if (direction == Direction.DEBIT && kind != EventKind.FEE)
                Extractors.walletRecipient(text, m.sender) else null
            val accountHint = Extractors.accountHint(text)

            var confidence = template.baseConfidence
            if (signal?.strong == true) confidence += 15 else if (signal != null) confidence += 5
            if (reference != null) confidence += 10
            if (accountHint != null) confidence += 5
            if (balance != null) confidence += 5
            if (txAmounts.size > 1) confidence -= 15

            return ParseOutcome.Accepted(event(
                m,
                templateId = template.id,
                templateVersion = template.version,
                kind = kind,
                direction = direction,
                amount = primary.minor,
                fee = if (kind == EventKind.FEE) null else amounts.firstOrNull { it.role == AmountRole.FEE && it.currency == "NPR" }?.minor,
                balance = balance,
                accountHint = accountHint,
                reference = reference,
                recipient = recipient,
                // Remarks carry the IBFT reference and purpose; they are more
                // useful (and matchable) than a generic counterparty guess.
                counterparty = if (kind == EventKind.FEE) null else Extractors.remarks(text)
                    ?: Extractors.counterparty(text, direction)
                    ?: if (recipient != null) Extractors.walletName(text) else null,
                channel = Extractors.channel(text),
                confidence = confidence,
            ))
        }
        return ParseOutcome.Ignored(IgnoreReason.AMBIGUOUS)
    }

    private fun event(
        m: Message,
        templateId: String,
        templateVersion: Int,
        kind: EventKind,
        direction: Direction,
        amount: Long,
        fee: Long?,
        balance: Long?,
        accountHint: String?,
        reference: String?,
        recipient: String?,
        counterparty: String?,
        channel: Channel?,
        confidence: Int,
    ): SanitizedEvent {
        val canonicalReference = reference?.uppercase()?.replace("-", "")
        val phone = recipient?.takeIf { it.length == 10 && it.all(Char::isDigit) }
        val hasLink = Gates.URL.containsMatchIn(m.text)
        return SanitizedEvent(
            parserVersion = PARSER_VERSION,
            templateId = templateId,
            templateVersion = templateVersion,
            contentFingerprint = fingerprinter.hmacHex("content\n${m.sender}\n${m.text}"),
            sender = m.sender,
            receivedAt = m.receivedAt,
            kind = kind,
            direction = direction,
            amountMinor = amount,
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
            channel = channel,
            confidence = (if (hasLink) confidence - 30 else confidence).coerceIn(0, 100),
        )
    }

    private companion object {
        /** The layout was matched word for word and is tested with a sample. */
        const val FORMAT_CONFIDENCE = 95
    }
}

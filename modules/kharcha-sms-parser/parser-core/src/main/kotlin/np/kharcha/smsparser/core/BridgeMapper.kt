package np.kharcha.smsparser.core

/**
 * The single place that decides what crosses into JavaScript. Keys must match
 * `SanitizedSmsEvent` in src/parser/contract.ts, which rejects unknown keys.
 */
object BridgeMapper {
    val KEYS: List<String> = listOf(
        "schemaVersion", "parserVersion", "templateId", "templateVersion", "contentFingerprint", "sender",
        "receivedAt", "kind", "direction", "amountMinor", "currency", "feeMinor", "balanceMinor", "accountHint",
        "referenceFingerprint", "referenceTail", "reference", "recipientPhone", "recipientFingerprint", "counterparty", "counterpartyHint", "channel", "confidence",
    )

    fun toMap(e: SanitizedEvent): Map<String, Any?> = linkedMapOf(
        "schemaVersion" to SCHEMA_VERSION,
        "parserVersion" to e.parserVersion,
        "templateId" to e.templateId,
        "templateVersion" to e.templateVersion,
        "contentFingerprint" to e.contentFingerprint,
        "sender" to e.sender,
        "receivedAt" to e.receivedAt,
        "kind" to e.kind.wire,
        "direction" to e.direction.wire,
        "amountMinor" to e.amountMinor,
        "currency" to e.currency,
        "feeMinor" to e.feeMinor,
        "balanceMinor" to e.balanceMinor,
        "accountHint" to e.accountHint,
        "referenceFingerprint" to e.referenceFingerprint,
        "referenceTail" to e.referenceTail,
        "reference" to e.reference,
        "recipientPhone" to e.recipientPhone,
        "recipientFingerprint" to e.recipientFingerprint,
        "counterparty" to e.counterparty,
        "counterpartyHint" to e.counterpartyHint,
        "channel" to e.channel?.wire,
        "confidence" to e.confidence,
    )
}

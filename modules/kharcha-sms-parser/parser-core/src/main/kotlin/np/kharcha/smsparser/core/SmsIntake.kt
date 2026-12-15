package np.kharcha.smsparser.core

/**
 * The only path from a raw message to JavaScript (wired up in Phase 3).
 * Accepted messages are reduced to the bridge map; ignored ones produce
 * nothing at all. The raw message is not retained after `onMessage` returns.
 */
class SmsIntake(
    private val parser: SmsParser,
    private val emit: (Map<String, Any?>) -> Unit,
) {
    /** Returns the ignore reason, or null if an event was emitted. Never the text. */
    fun onMessage(sender: String, body: String, receivedAtMillis: Long, diagnose: ((SmsRejectStage) -> Unit)? = null): IgnoreReason? {
        // "APP." senders are reserved for app notifications; an SMS may never use their templates.
        if (TextNormalizer.normalizeSender(sender).startsWith("APP.")) {
            diagnose?.invoke(SmsRejectStage.RESERVED_SENDER)
            return IgnoreReason.NOT_FINANCIAL
        }
        return when (val outcome = parser.parse(RawSms(sender, body, receivedAtMillis), diagnose)) {
            is ParseOutcome.Accepted -> {
                emit(BridgeMapper.toMap(outcome.event))
                null
            }
            is ParseOutcome.Ignored -> outcome.reason
        }
    }
}

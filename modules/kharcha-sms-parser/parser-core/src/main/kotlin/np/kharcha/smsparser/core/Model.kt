package np.kharcha.smsparser.core

/** Bump when parsing behaviour changes; recorded with every observation. */
const val PARSER_VERSION = "1.2.0"

/** Must equal SANITIZED_EVENT_SCHEMA_VERSION in src/parser/contract.ts. */
const val SCHEMA_VERSION = 2

/**
 * A raw message. Lives only on the native side, only for the duration of one
 * parse call. It is never written to disk, logged or sent over the bridge;
 * `toString` is redacted so it cannot leak through logging by accident.
 */
class RawSms(val sender: String, val body: String, val receivedAtMillis: Long) {
    override fun toString(): String = "RawSms(sender=<redacted>, body=<redacted ${body.length} chars>)"
}

enum class Direction(val wire: String) { DEBIT("debit"), CREDIT("credit") }

enum class EventKind(val wire: String) {
    CREDIT("credit"),
    DEBIT("debit"),
    PAYMENT("payment"),
    TRANSFER_OUT("transfer_out"),
    TRANSFER_IN("transfer_in"),
    WALLET_LOAD("wallet_load"),
    REFUND("refund"),
    REVERSAL("reversal"),
    FEE("fee"),
}

enum class Channel(val wire: String) {
    ATM("atm"), POS("pos"), QR("qr"), INTERBANK("interbank"), WALLET("wallet"), ONLINE("online")
}

enum class IgnoreReason(val wire: String) {
    EMPTY("empty"),
    PERSONAL_SENDER("personal_sender"),
    OTP_OR_CREDENTIAL("otp_or_credential"),
    FAILED_TRANSACTION("failed_transaction"),
    NOT_COMPLETED("not_completed"),
    PROMOTIONAL("promotional"),
    NOT_FINANCIAL("not_financial"),
    UNSUPPORTED_CURRENCY("unsupported_currency"),
    AMBIGUOUS("ambiguous"),
    // App notifications only (see NotificationIntake).
    /** Package is not on the provider allowlist, or the user did not select it. Text never read. */
    SOURCE_NOT_APPROVED("source_not_approved"),
    /** Ongoing, group summary, messaging-style or a category that is never financial. */
    NOT_ELIGIBLE("not_eligible"),
    /** No readable text: hidden, redacted by the system, or empty. */
    REDACTED("redacted"),
}

/**
 * Everything the app may know about a financial message. Contains no message
 * text: only typed fields, a masked counterparty label, the last digits of the
 * user's account, and keyed fingerprints.
 */
data class SanitizedEvent(
    val parserVersion: String,
    val templateId: String,
    val templateVersion: Int,
    val contentFingerprint: String,
    val sender: String,
    val receivedAt: Long,
    val kind: EventKind,
    val direction: Direction,
    val amountMinor: Long,
    val currency: String,
    val feeMinor: Long?,
    val balanceMinor: Long?,
    val accountHint: String?,
    val referenceFingerprint: String?,
    val referenceTail: String?,
    val reference: String? = null,
    val recipientPhone: String? = null,
    val recipientFingerprint: String? = null,
    val counterparty: String?,
    /** Last 4 digits of the counterparty phone/wallet number, if present. */
    val counterpartyHint: String? = null,
    val channel: Channel?,
    val confidence: Int,
)

sealed interface ParseOutcome {
    data class Accepted(val event: SanitizedEvent) : ParseOutcome
    /** Carries only the reason. Nothing from an ignored message is kept. */
    data class Ignored(val reason: IgnoreReason) : ParseOutcome
}

package np.kharcha.smsparser.core

/** Synthetic sender used for a provider's app notifications; never a real SMS sender ID. */
fun notificationSender(providerId: String): String = "APP." + providerId.uppercase()

/**
 * The text fields copied from one posted app notification, plus the metadata
 * needed to recognise repeats. Like [RawSms] it lives only in memory for one
 * parse; only eligible payment text is archived locally. Images, actions,
 * people, conversation messages and every other extra are never copied.
 */
class RawNotification(
    val packageName: String,
    /** StatusBarNotification key. Reused when an app updates a notification. */
    val key: String,
    /** When the system posted (or re-posted) it. */
    val postedAt: Long,
    /** Notification.when: the event time the app set, often stable across updates. */
    val whenMillis: Long,
    val title: String?,
    val text: String?,
    val bigText: String?,
    val textLines: List<String>,
    val subText: String?,
    val category: String?,
    val ongoing: Boolean,
    val groupSummary: Boolean,
    val messagingStyle: Boolean,
) {
    override fun toString(): String = "RawNotification(package=$packageName, text=<redacted>)"
}

/**
 * One sanitized observation from a notification: the same bridge map an SMS
 * produces ([BridgeMapper]), plus where it came from. [sourceFingerprint] is a
 * keyed hash of (package, notification key, event time, normalized text), so
 * the same posting delivered twice (rebind, update with identical text) is
 * recognised, while a new payment with identical wording is not.
 */
data class NotificationObservation(
    val providerId: String,
    val packageName: String,
    val sourceFingerprint: String,
    val event: Map<String, Any?>,
)

/**
 * The only path from a raw notification to JavaScript. Mirrors [SmsIntake]:
 * the shared [SmsParser] (same privacy gates, same templates, same field
 * extractors) turns text into a sanitized event; nothing else leaves.
 *
 * Order of checks, cheapest and most privacy-protective first:
 * 1. the package must map to a provider ([providerFor]); otherwise nothing,
 *    not even the title, is looked at;
 * 2. ongoing, group-summary, conversation-style and non-financial categories
 *    are dropped without reading text;
 * 3. only title, text, big text, inbox lines and sub text are read;
 * 4. OTP, failed, pending and promotional content is dropped by [Gates].
 */
class NotificationIntake(
    private val parser: SmsParser,
    private val fingerprinter: Fingerprinter,
    /** Provider id for an approved, user-selected package; null rejects it. */
    private val providerFor: (packageName: String) -> String?,
) {
    // Invoked after source and category checks, once per candidate including
    // unrecognized inbox lines. Raw content never enters the ledger envelope.
    var onCandidate: ((String, NotificationObservation?, IgnoreReason?) -> Unit)? = null

    /** Returns null if at least one observation was emitted, otherwise the reason. Never any text. */
    fun onNotification(n: RawNotification, emit: (NotificationObservation) -> Unit): IgnoreReason? {
        val providerId = providerFor(n.packageName) ?: return IgnoreReason.SOURCE_NOT_APPROVED
        if (n.ongoing || n.groupSummary || n.messagingStyle) return IgnoreReason.NOT_ELIGIBLE
        if (n.category != null && n.category in NEVER_FINANCIAL) return IgnoreReason.NOT_ELIGIBLE

        val bodies = bodies(n)
        if (bodies.isEmpty()) return IgnoreReason.REDACTED
        val sender = notificationSender(providerId)
        val at = eventTime(n)
        var firstReason: IgnoreReason? = null
        var emitted = false
        for (body in bodies) {
            when (val out = parser.parse(RawSms(sender, body, at))) {
                is ParseOutcome.Accepted -> {
                    val sourceFingerprint = fingerprinter.hmacHex(
                        "notification-source\n${n.packageName}\n${n.key}\n${at}\n${TextNormalizer.normalize(body)}",
                    )
                    val observation = NotificationObservation(providerId, n.packageName, sourceFingerprint, BridgeMapper.toMap(out.event))
                    onCandidate?.invoke(body, observation, null)
                    emit(observation)
                    emitted = true
                }
                is ParseOutcome.Ignored -> {
                    onCandidate?.invoke(body, null, out.reason)
                    if (firstReason == null) firstReason = out.reason
                }
            }
        }
        return if (emitted) null else firstReason ?: IgnoreReason.NOT_FINANCIAL
    }

    companion object {
        /** Notification.CATEGORY_* values that are never a completed payment alert. */
        val NEVER_FINANCIAL = setOf(
            "msg", "call", "missed_call", "email", "social", "promo", "progress", "navigation", "transport",
            "sys", "alarm", "reminder", "event", "location_sharing", "stopwatch", "recommendation",
        )
        private const val MAX_PIECE = 1000
        private val TRAILING = Regex("[\\s.!?:;,।]+$")

        /**
         * Text to parse. The expanded text replaces the short text (it is the
         * longer version of the same message). Inbox-style lines are separate
         * entries, each parsed on its own with the title as context.
         */
        fun bodies(n: RawNotification): List<String> {
            fun clean(s: String?): String? = s?.take(MAX_PIECE)?.replace(TRAILING, "")?.trim()?.takeIf { it.isNotEmpty() }
            fun join(vararg parts: String?): String? =
                parts.mapNotNull { clean(it) }.distinct().joinToString(". ").takeIf { it.isNotEmpty() }
            val title = clean(n.title)
            val sub = clean(n.subText)
            val main = clean(n.bigText) ?: clean(n.text)
            val lines = n.textLines.mapNotNull { clean(it) }.distinct()
            return when {
                clean(n.bigText) == null && lines.isNotEmpty() -> lines.mapNotNull { join(title, it, sub) }
                main != null -> listOfNotNull(join(title, main, sub))
                else -> listOfNotNull(join(title, sub))
            }
        }

        /** The app's event time when plausible, otherwise the posting time. */
        fun eventTime(n: RawNotification): Long =
            if (n.whenMillis > 0 && n.whenMillis in (n.postedAt - 2 * DAY)..(n.postedAt + 5 * MINUTE)) n.whenMillis else n.postedAt

        private const val MINUTE = 60_000L
        private const val DAY = 86_400_000L
    }
}

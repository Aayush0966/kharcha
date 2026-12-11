package np.kharcha.smsparser.core

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SmsIntakeTest {
    private val parser = SmsParser(fingerprinter = SoftwareHmacFingerprinter(ByteArray(32) { 3 }))

    @Test
    fun emitsOnlySanitizedMapsAndNothingForIgnoredMessages() {
        val emitted = mutableListOf<Map<String, Any?>>()
        val intake = SmsIntake(parser) { emitted += it }

        assertNull(intake.onMessage("SYN-BANK", "NPR 250 debited from your A/C XX12 at Synthetic Shop", 1L))
        assertEquals(IgnoreReason.OTP_OR_CREDENTIAL, intake.onMessage("SYN-BANK", "Your OTP is 123456 for NPR 250", 2L))
        assertEquals(IgnoreReason.PERSONAL_SENDER, intake.onMessage("9800000001", "NPR 250 debited", 3L))

        assertEquals(1, emitted.size)
        val payload = emitted.single()
        assertEquals(BridgeMapper.KEYS, payload.keys.toList())
        assertTrue(payload.values.none { it is String && it.contains("debited") })
        assertFalse(payload.containsKey("body"))
    }
}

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

    @Test
    fun samplesArePaymentMessagesNeverCodesPeopleOrAdvertisements() {
        assertTrue(Gates.isSample("OTHER_BANK", "Your A/C ##1234 is debited by NPR 250 on 2026-01-01"))
        assertTrue(Gates.isSample("OTHER_BANK", "Payment of Rs. 250 failed"))
        assertTrue(Gates.isSample("APP", "Your payment of Rs 250 is pending"))
        assertFalse(Gates.isSample("OTHER_BANK", "Your OTP is 000000 for a payment of NPR 250"))
        assertFalse(Gates.isSample("9800000000", "I transferred Rs 250 to you"))
        assertFalse(Gates.isSample("SHOP", "Hurry, 20% discount above Rs 250. Limited time offer"))
        assertFalse(Gates.isSample("APP", "See you at 5"))
    }
}

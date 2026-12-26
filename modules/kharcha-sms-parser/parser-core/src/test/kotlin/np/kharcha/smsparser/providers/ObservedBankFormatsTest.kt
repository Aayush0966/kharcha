package np.kharcha.smsparser.providers

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import np.kharcha.smsparser.core.Channel
import np.kharcha.smsparser.core.Direction
import np.kharcha.smsparser.core.EventKind
import np.kharcha.smsparser.core.IgnoreReason
import np.kharcha.smsparser.core.ParseOutcome
import np.kharcha.smsparser.core.RawSms
import np.kharcha.smsparser.core.SmsParser
import np.kharcha.smsparser.core.SoftwareHmacFingerprinter

class ObservedBankFormatsTest {
    private val parser = SmsParser(SoftwareHmacFingerprinter(ByteArray(32)), Providers.REGISTRY::formatsFor)
    private fun parse(sender: String, text: String) = parser.parse(RawSms(sender, text, 0L))

    @Test
    fun globalImeCurrencylessEsewaPaymentDoesNotAssertOwnership() {
        val text = "Payment successful to eSewa with amount 87.50 and remarks MOS/eSewa/9800000000/demo\n" +
            "From a/c : ###1234\nTxn ID : DEMO12345"
        val event = assertIs<ParseOutcome.Accepted>(parse("GBIME_ALERT", text)).event
        assertEquals(8750L, event.amountMinor)
        assertEquals("NPR", event.currency)
        assertEquals("1234", event.accountHint)
        assertEquals("eSewa", event.counterparty)
        assertEquals("0000", event.counterpartyHint)
        assertEquals("9800000000", event.recipientPhone)
        assertEquals("DEMO12345", event.reference)
        assertEquals(SoftwareHmacFingerprinter(ByteArray(32)).phoneFingerprint("+9779800000000"), event.recipientFingerprint)
        assertEquals(Direction.DEBIT, event.direction)
        assertEquals(EventKind.PAYMENT, event.kind)
        assertEquals(Channel.WALLET, event.channel)
        assertEquals(IgnoreReason.NOT_FINANCIAL, assertIs<ParseOutcome.Ignored>(parse("LAXMI", text)).reason)
        assertEquals(IgnoreReason.OTP_OR_CREDENTIAL, assertIs<ParseOutcome.Ignored>(parse("GBIME_ALERT", "$text OTP 123456")).reason)
        assertEquals(IgnoreReason.NOT_FINANCIAL, assertIs<ParseOutcome.Ignored>(parse("GBIME_ALERT", text.replace("87.50", "87.501"))).reason)
    }

    @Test
    fun onlyExplicitDestinationsAndCompleteIdsAreExtracted() {
        fun payment(details: String) = assertIs<ParseOutcome.Accepted>(parse("GBIME_ALERT",
            "Your account 9800001111 debited NPR 50 to Khalti $details")).event
        val e = payment("+977-९८००००२२२२ Txn ID: Ab-2026/01_7789")
        assertEquals("9800002222", e.recipientPhone)
        assertEquals("Ab-2026/01_7789", e.reference)
        assertEquals(null, payment("Ref 9800003333. Call 9800004444").recipientPhone)
        val outgoing = assertIs<ParseOutcome.Accepted>(parse("APP.ESEWA",
            "NPR 50 sent from your wallet 9800001111 to 9800002222. Ref 123456")).event
        assertEquals("9800002222", outgoing.recipientPhone)
        val masked = payment("98XXXX5555")
        assertEquals(null, masked.recipientPhone)
        assertEquals("5555", masked.counterpartyHint)
    }

    @Test
    fun globalImeFonepayFpqrUsesQrChannel() {
        val event = assertIs<ParseOutcome.Accepted>(parse("GBIME_ALERT",
            "Dear user, Your account ##1234 is debited by NPR 50 on 2026-01-01 10:20:30 by:FonePay:FPQR:1234567890",
        )).event
        assertEquals(5000L, event.amountMinor)
        assertEquals("1234", event.accountHint)
        assertEquals(EventKind.PAYMENT, event.kind)
        assertEquals(Channel.QR, event.channel)
    }

    @Test
    fun laxmiAlertsUseOnlyTheOwnersLastFourDigitsAndResolveTheRail() {
        fun laxmi(verb: String, amount: String, remarks: String) = assertIs<ParseOutcome.Accepted>(parse(
            "LAXMI", "Dear Customer, Your #00001234 has been $verb by NPR $amount on 01/01/26. Remarks:$remarks -Laxmi Sunrise",
        )).event
        val credit = laxmi("credited", "3,500.00", "FON:IBFT:12345678:DEMO")
        val debit = laxmi("debited", "91.00", "IBFT/12345678/DEMO;00009876/demo")
        val load = laxmi("debited", "90.00", "ESEWA LOAD/9800000000,UPI-12340000")
        assertEquals(listOf("1234", "1234", "1234"), listOf(credit, debit, load).map { it.accountHint })
        assertEquals(listOf(350000L, 9100L, 9000L), listOf(credit, debit, load).map { it.amountMinor })
        assertEquals(listOf(EventKind.TRANSFER_IN, EventKind.TRANSFER_OUT, EventKind.WALLET_LOAD), listOf(credit, debit, load).map { it.kind })
        assertEquals(Channel.INTERBANK, debit.channel)
        assertEquals("0000", load.counterpartyHint)
        // The remarks of a transfer survive as its label, so both sides can be paired.
        assertEquals("FON:IBFT:12345678:DEMO", credit.counterparty)
        assertEquals("12345678", credit.reference)
        assertEquals("IBFT/12345678/DEMO;00009876/demo", debit.counterparty)
        assertEquals("ESEWA", load.counterparty)
        assertEquals("UPI-12340000", load.reference)
    }
}

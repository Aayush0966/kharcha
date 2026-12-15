package np.kharcha.smsparser.core

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ParserUnitTest {
    private val key = ByteArray(32) { it.toByte() }
    private val parser = SmsParser(fingerprinter = SoftwareHmacFingerprinter(key))

    private fun accept(body: String, sender: String = "SYN-BANK"): SanitizedEvent {
        val out = parser.parse(RawSms(sender, body, 0))
        assertIs<ParseOutcome.Accepted>(out, "expected accepted for: $body (got $out)")
        return out.event
    }

    // -- Numbers -----------------------------------------------------------------

    @Test
    fun devanagariDigitsBecomeAscii() {
        assertEquals("0123456789", TextNormalizer.asciiDigits("०१२३४५६७८९"))
        assertEquals("Rs 12", TextNormalizer.asciiDigits("Rs १2"))
    }

    @Test
    fun amountsParseExactlyInMinorUnits() {
        assertEquals(10_000_050L, AmountExtractor.toMinor("1,00,000.50"))
        assertEquals(100_000_000L, AmountExtractor.toMinor("1,000,000"))
        assertEquals(1L, AmountExtractor.toMinor("0.01"))
        assertEquals(10L, AmountExtractor.toMinor("0.1"))
        assertNull(AmountExtractor.toMinor("1.005"), "more than two decimals is rejected, not rounded")
        assertNull(AmountExtractor.toMinor("0"))
        assertNull(AmountExtractor.toMinor("1,,000"))
        assertNull(AmountExtractor.toMinor("1.2.3"))
    }

    @Test
    fun everyRupeeSpellingIsRecognised() {
        for (prefix in listOf("NPR ", "NPR.", "Rs ", "Rs.", "NRs ", "NRs.", "रु ", "रु.", "रू ")) {
            assertEquals(12_345L, accept("${prefix}123.45 debited from your A/C XX12").amountMinor, prefix)
        }
        assertEquals(50_000L, accept("Your A/C XX12 was debited 500 NPR").amountMinor)
    }

    @Test
    fun bareNumbersAreNotMoney() {
        val out = parser.parse(RawSms("SYN-BANK", "Your A/C XX12 has been debited by 500.", 0))
        assertEquals(ParseOutcome.Ignored(IgnoreReason.NOT_FINANCIAL), out)
    }

    @Test
    fun balanceAndFeeAreSeparatedFromTheAmount() {
        val e = accept("NPR 2,000 transferred from your A/C XX12 to Synthetic Traders. Service charge NPR 5. Avl Bal NPR 900")
        assertEquals(200_000L, e.amountMinor)
        assertEquals(500L, e.feeMinor)
        assertEquals(90_000L, e.balanceMinor)
    }

    @Test
    fun balanceWordInEarlierSentenceDoesNotMislabel() {
        val e = accept("Your balance is low. NPR 500 debited from your A/C XX12")
        assertEquals(50_000L, e.amountMinor)
    }

    // -- Gates -------------------------------------------------------------------

    @Test
    fun otpMessagesAreDroppedEvenWithAmounts() {
        for (body in listOf(
            "OTP for NPR 500 debit is 123456",
            "Use one-time password 998877 to confirm NPR 1,000 payment",
            "Your security code is 4455 for transaction of NPR 50",
            "Do not share this code 7788 with anyone. NPR 20 debited",
        )) {
            assertEquals(ParseOutcome.Ignored(IgnoreReason.OTP_OR_CREDENTIAL), parser.parse(RawSms("SYN-BANK", body, 0)), body)
        }
    }

    @Test
    fun personalSendersAreNeverParsed() {
        assertTrue(Gates.isPersonalSender("9800000001"))
        assertTrue(Gates.isPersonalSender("+977 9800000001"))
        assertFalse(Gates.isPersonalSender("SYN-BANK"))
        assertFalse(Gates.isPersonalSender("4444"), "short codes are allowed")
    }

    @Test
    fun reversalOfFailedTransactionIsNotDroppedAsFailure() {
        val e = accept("NPR 700 reversed to your A/C XX12 for failed transaction")
        assertEquals(EventKind.REVERSAL, e.kind)
        assertEquals(Direction.CREDIT, e.direction)
    }

    // -- Fields ------------------------------------------------------------------

    @Test
    fun accountHintKeepsAtMostFourDigitsAndPrefersYourAccount() {
        assertEquals("7890", Extractors.accountHint("from your A/C 001234567890 to A/C XX5555"))
        assertEquals("5555", Extractors.accountHint("to A/C XX1111 from your account XX5555"))
        assertNull(Extractors.accountHint("A/C XXXX"))
    }

    @Test
    fun counterpartyIsMaskedAndBounded() {
        assertEquals("Shop", Extractors.sanitizeLabel("Shop 9812345678"))
        assertNull(Extractors.sanitizeLabel("98XXXXXX21"))
        assertNull(Extractors.sanitizeLabel("your wallet"))
        assertNull(Extractors.sanitizeLabel("A/C XXXX9876"))
        assertEquals("eSewa", Extractors.sanitizeLabel("your eSewa wallet"))
        assertTrue((Extractors.sanitizeLabel("A".repeat(100)) ?: "").length <= 40)
    }

    @Test
    fun referenceNeedsADigitAndIsFingerprinted() {
        assertEquals("AB-12-CD", Extractors.reference("Ref: AB-12-CD"))
        assertNull(Extractors.reference("Transaction successful"))
        val e = accept("NPR 10 debited from your A/C XX12. Ref 99887766")
        assertEquals("99887766", e.reference)
        assertEquals("7766", e.referenceTail)
        assertEquals(64, e.referenceFingerprint?.length)
        assertFalse(e.referenceFingerprint!!.contains("99887766"))
    }

    @Test
    fun fingerprintsAreKeyedAndDeterministic() {
        val body = "NPR 10 debited from your A/C XX12"
        val a = parser.parse(RawSms("SYN-BANK", body, 0)) as ParseOutcome.Accepted
        val b = parser.parse(RawSms("syn-bank", "  $body ", 999)) as ParseOutcome.Accepted
        assertEquals(a.event.contentFingerprint, b.event.contentFingerprint, "same message, same fingerprint")
        val other = SmsParser(fingerprinter = SoftwareHmacFingerprinter(ByteArray(32) { 7 }))
        val c = other.parse(RawSms("SYN-BANK", body, 0)) as ParseOutcome.Accepted
        assertNotEquals(a.event.contentFingerprint, c.event.contentFingerprint, "different key, different fingerprint")
    }

    @Test
    fun rawSmsNeverPrintsItsContent() {
        val raw = RawSms("SYN-BANK", "secret body NPR 5", 0)
        assertFalse(raw.toString().contains("secret"))
        assertFalse(raw.toString().contains("SYN-BANK"))
    }

    @Test
    fun softwareKeyMustBe256Bits() {
        assertFailsWith<IllegalArgumentException> { SoftwareHmacFingerprinter(ByteArray(16)) }
    }

    // -- Bridge ------------------------------------------------------------------

    @Test
    fun bridgeMapHasExactlyTheContractKeys() {
        val e = accept("NPR 10 debited from your A/C XX12 at Synthetic Shop")
        assertEquals(BridgeMapper.KEYS, BridgeMapper.toMap(e).keys.toList())
    }

    // -- Templates ---------------------------------------------------------------

    private fun institutionTemplate(version: Int, verified: Boolean = true, senders: Set<String> = setOf("SYN-VERIFIED")) =
        SmsTemplate(
            id = "syn-institution.debit", version = version, institutionId = "syn", senders = senders,
            priority = 1000, any = listOf(Regex("(?i)\\bwithdrawal\\b")), fixedDirection = Direction.DEBIT,
            debitKind = EventKind.DEBIT, baseConfidence = 70, verified = verified,
        )

    @Test
    fun registryRejectsUnverifiedInstitutionTemplates() {
        assertFailsWith<TemplateRegistryException> { TemplateRegistry(listOf(institutionTemplate(1, verified = false))) }
        assertFailsWith<TemplateRegistryException> { TemplateRegistry(listOf(institutionTemplate(1, senders = emptySet()))) }
        assertFailsWith<TemplateRegistryException> { TemplateRegistry(listOf(institutionTemplate(1), institutionTemplate(1))) }
    }

    @Test
    fun registryKeepsNewestVersionAndPrefersInstitutionTemplatesForTheirSender() {
        val registry = TemplateRegistry(GenericTemplates.V1 + institutionTemplate(1) + institutionTemplate(2))
        val forSender = registry.candidatesFor("SYN-VERIFIED")
        assertEquals("syn-institution.debit@2", forSender.first().key)
        assertEquals(1, forSender.count { it.id == "syn-institution.debit" })
        assertTrue(registry.candidatesFor("SYN-OTHER").none { it.institutionId != null })

        val p = SmsParser(registry, SoftwareHmacFingerprinter(key))
        val e = (p.parse(RawSms("SYN-VERIFIED", "Withdrawal of NPR 50 completed successfully", 0)) as ParseOutcome.Accepted).event
        assertEquals("syn-institution.debit", e.templateId)
        assertEquals(2, e.templateVersion)
    }

    @Test
    fun noInstitutionTemplatesShipInPhaseOne() {
        assertTrue(GenericTemplates.V1.all { it.institutionId == null && it.senders.isEmpty() && !it.verified })
    }
}

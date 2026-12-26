package np.kharcha.smsparser.providers

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import np.kharcha.smsparser.core.AmountExtractor
import np.kharcha.smsparser.core.BridgeMapper
import np.kharcha.smsparser.core.ParseOutcome
import np.kharcha.smsparser.core.RawSms
import np.kharcha.smsparser.core.SmsParser
import np.kharcha.smsparser.core.SoftwareHmacFingerprinter
import np.kharcha.smsparser.core.notificationSender
import org.json.JSONObject

/** Runs every sample in banks/<id>.json through the real parser. Nothing here needs editing to add a bank. */
class BankSamplesTest {
    private val dir = File(System.getProperty("kharcha.banksDir") ?: "../../../banks")
    private val parser = SmsParser(SoftwareHmacFingerprinter(ByteArray(32)), Providers.REGISTRY::formatsFor)

    private fun problems(bank: JSONObject): List<String> {
        val id = bank.getString("id")
        val samples = bank.optJSONArray("samples") ?: return emptyList()
        return (0 until samples.length()).flatMap { i ->
            val sample = samples.getJSONObject(i)
            val sender = if (sample.optString("via") == "app") notificationSender(id) else bank.getJSONArray("smsSenders").getString(0)
            val out = parser.parse(RawSms(sender, sample.getString("message"), 0))
            val expect = sample.get("expect")
            val wrong = when {
                expect !is JSONObject -> if (out is ParseOutcome.Ignored) emptyList() else listOf("should be ignored")
                out !is ParseOutcome.Accepted -> listOf("was not read: $out")
                else -> differences(id, expect, BridgeMapper.toMap(out.event))
            }
            wrong.map { "$id sample ${i + 1}: $it" }
        }
    }

    private fun differences(id: String, expect: JSONObject, event: Map<String, Any?>): List<String> {
        val label = event["counterparty"] as String?
        return expect.keys().asSequence().toList().mapNotNull { key ->
            val want: Any = expect.getString(key)
            val (expected, got) = when (key) {
                "format" -> "$id.$want" to event["templateId"]
                "amount" -> AmountExtractor.toMinor("$want") to event["amountMinor"]
                "fee" -> AmountExtractor.toMinor("$want") to event["feeMinor"]
                "balance" -> AmountExtractor.toMinor("$want") to event["balanceMinor"]
                "account" -> want to event["accountHint"]
                "payee" -> want to label
                "phone" -> want to event["recipientPhone"]
                "reference" -> want to event["reference"]
                else -> want to "unknown key"
            }
            if (expected == got) null else "$key should be $expected, was $got"
        } + listOfNotNull("the label is longer than the app accepts".takeIf { (label?.length ?: 0) > 120 })
    }

    @Test
    fun everySampleIsReadAsExpected() {
        val files = dir.listFiles { f -> f.name.endsWith(".json") && f.name != "schema.json" }!!.sorted()
        assertTrue(files.isNotEmpty(), "no bank files in $dir")
        assertEquals(emptyList(), files.flatMap { problems(JSONObject(it.readText())) })
        assertEquals(files.map { it.name.removeSuffix(".json") }.toSet(), Providers.REGISTRY.providers.map { it.id }.toSet())
    }
}

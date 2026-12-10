package np.kharcha.smsparser.providers

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SourceAllowlistTest {
    private val registry = Providers.REGISTRY

    @Test
    fun globalImeSenderIsAllowedOnlyWithAGlobalAccount() {
        assertEquals(setOf("GBIME_ALERT"), registry.allowedSmsSenders(setOf("gibl"), emptyList()))
        assertTrue(registry.allowedSmsSenders(emptySet(), emptyList()).isEmpty())
        assertEquals(setOf("LAXMI"), registry.allowedSmsSenders(setOf("laxmi-sunrise"), emptyList()))
    }

    @Test
    fun ncellIsNeverAllowed() {
        val all = registry.allowedSmsSenders(registry.providers.map { it.id }.toSet(), emptyList())
        assertFalse("NCELL" in all)
    }

    @Test
    fun walletsHaveNoSmsSendersButAreReadByNotification() {
        assertTrue(registry.allowedSmsSenders(setOf("khalti", "esewa"), emptyList()).isEmpty())
        assertNotNull(registry.notificationAppFor("com.khalti"))
        assertNull(registry.notificationAppFor("com.example.unlisted"))
    }

    @Test
    fun userMappedSendersAreKeptAndNormalized() {
        assertEquals(setOf("GBIME_ALERT", "NABIL_ALERT"), registry.allowedSmsSenders(setOf("gibl"), listOf(" nabil_alert ")))
        // A user mapping can never claim the reserved notification sender space.
        assertTrue(registry.allowedSmsSenders(emptySet(), listOf("APP.KHALTI")).isEmpty())
    }

    @Test(expected = ProviderRegistryException::class)
    fun aWalletListingAnSmsSenderIsRejected() {
        ProviderRegistry(
            listOf(object : ProviderProfile by np.kharcha.smsparser.providers.khalti.Khalti {
                override val senderAliases = setOf("KHALTI")
            }),
        )
    }
}

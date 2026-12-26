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
        assertNotNull(registry.appFor("com.khalti"))
        assertNull(registry.appFor("com.example.unlisted"))
    }

    @Test
    fun userMappedSendersAreKeptAndNormalized() {
        assertEquals(setOf("GBIME_ALERT", "NABIL_ALERT"), registry.allowedSmsSenders(setOf("gibl"), listOf(" nabil_alert ")))
        // A user mapping can never claim the reserved notification sender space.
        assertTrue(registry.allowedSmsSenders(emptySet(), listOf("APP.KHALTI")).isEmpty())
    }

    private fun provider(id: String, type: ProviderType, senders: Set<String> = emptySet(), packageName: String? = null) =
        Provider(id, id, type, senders, listOfNotNull(packageName).map { ProviderApp(it, emptySet()) }, emptyList())

    @Test(expected = ProviderRegistryException::class)
    fun aWalletListingAnSmsSenderIsRejected() {
        ProviderRegistry(listOf(provider("demo", ProviderType.WALLET, setOf("DEMO"))))
    }

    @Test(expected = ProviderRegistryException::class)
    fun twoBanksCannotShareASender() {
        ProviderRegistry(listOf(provider("a1", ProviderType.BANK, setOf("DEMO")), provider("b1", ProviderType.BANK, setOf("demo"))))
    }

    @Test(expected = ProviderRegistryException::class)
    fun twoProvidersCannotShareAnApp() {
        ProviderRegistry(listOf(provider("a1", ProviderType.BANK, packageName = "a.b"), provider("b1", ProviderType.WALLET, packageName = "a.b")))
    }

    @Test(expected = ProviderRegistryException::class)
    fun anSmsSenderCannotPoseAsAnAppNotification() {
        ProviderRegistry(listOf(provider("a1", ProviderType.BANK, setOf("APP.KHALTI"))))
    }
}

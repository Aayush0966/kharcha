package np.kharcha.pdftext

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException

/**
 * Reads the text of a PDF the user picked (a bank or wallet statement) so
 * the import screen can show rows for the user to check. Offline; the text
 * is returned to JavaScript only for that preview and is never stored here.
 *
 * Also receives receipts shared into Kharcha (ACTION_SEND /
 * ACTION_SEND_MULTIPLE for application/pdf and text/plain, declared by
 * plugins/withShareReceipt.js): shared files are copied into the app cache
 * while Android's URI grant is alive, then JavaScript pulls them once via
 * getSharedReceipt and shows the review screen. Nothing is saved here.
 */
class KharchaPdfTextModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KharchaPdfText")

    Events(EVENT_SHARED_RECEIPT)

    OnCreate {
      appContext.currentActivity?.intent?.let { captureShare(it) }
    }

    OnNewIntent { intent ->
      captureShare(intent)
    }

    /** The pending shared receipt ({ uris, text, mimeType }), or null. Cleared once read. */
    AsyncFunction("getSharedReceipt") {
      synchronized(pendingLock) {
        val payload = pendingShare
        pendingShare = null
        payload
      }
    }

    AsyncFunction("extractText") { uri: String, password: String? ->
      val ctx = appContext.reactContext?.applicationContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No app context.", null)
      PDFBoxResourceLoader.init(ctx)
      val input = ctx.contentResolver.openInputStream(Uri.parse(uri))
        ?: throw CodedException("ERR_PDF_OPEN", "Could not open the file.", null)
      input.use { stream ->
        val doc = try {
          PDDocument.load(stream, password ?: "")
        } catch (e: InvalidPasswordException) {
          throw CodedException("ERR_PDF_PASSWORD", "This PDF is protected by a password.", e)
        } catch (e: IOException) {
          throw CodedException("ERR_PDF_READ", "This file could not be read as a PDF.", e)
        }
        doc.use {
          val pages = it.numberOfPages
          val stripper = PDFTextStripper().apply {
            // Keeps each statement row on one line even when columns were drawn separately.
            sortByPosition = true
            startPage = 1
            endPage = minOf(pages, MAX_PAGES)
          }
          mapOf("text" to stripper.getText(it), "pages" to pages)
        }
      }
    }
  }

  private fun captureShare(intent: Intent) {
    if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return
    val ctx = appContext.reactContext?.applicationContext ?: appContext.currentActivity ?: return
    val mimeType = intent.type
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.takeIf { it.isNotBlank() }
    val uris = sharedUris(intent).take(MAX_SHARED_FILES)
    val copied = uris.mapNotNull { copyToCache(ctx, it) }
    if (copied.isEmpty() && text == null) return
    synchronized(pendingLock) {
      pendingShare = mapOf(
        "uris" to copied,
        "text" to text,
        "mimeType" to mimeType,
      )
    }
    // Consume the intent so a recreation does not import the same share twice.
    appContext.currentActivity?.intent = Intent(Intent.ACTION_MAIN)
    runCatching { sendEvent(EVENT_SHARED_RECEIPT, mapOf<String, Any?>()) }
  }

  @Suppress("DEPRECATION")
  private fun sharedUris(intent: Intent): List<Uri> {
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
      }
      return list?.filterNotNull() ?: emptyList()
    }
    val single = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
    }
    return listOfNotNull(single)
  }

  /** Copies a shared file into the cache; returns its file URI, or null if unreadable/oversized. */
  private fun copyToCache(ctx: Context, uri: Uri): String? = runCatching {
    val dir = File(ctx.cacheDir, "shared-receipts").apply { mkdirs() }
    val out = File(dir, "receipt-${System.currentTimeMillis()}-${uri.hashCode()}.pdf")
    val input = ctx.contentResolver.openInputStream(uri) ?: return null
    input.use { stream ->
      out.outputStream().use { sink ->
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        var total = 0L
        while (true) {
          val read = stream.read(buffer)
          if (read < 0) break
          total += read
          if (total > MAX_SHARED_BYTES) {
            out.delete()
            return null
          }
          sink.write(buffer, 0, read)
        }
      }
    }
    Uri.fromFile(out).toString()
  }.getOrNull()

  private companion object {
    const val MAX_PAGES = 200
    const val MAX_SHARED_FILES = 10
    const val MAX_SHARED_BYTES = 25L * 1024 * 1024
    const val EVENT_SHARED_RECEIPT = "onSharedReceipt"
    val pendingLock = Any()
    var pendingShare: Map<String, Any?>? = null
  }
}

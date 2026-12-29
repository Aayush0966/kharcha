package np.kharcha.pdftext

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import java.util.concurrent.ExecutionException

/**
 * Reads the text of a PDF the user picked (a bank or wallet statement) so
 * the import screen can show rows for the user to check. Offline; the text
 * is returned to JavaScript only for that preview and is never stored here.
 *
 * Also receives receipts shared into Kharcha (ACTION_SEND /
 * ACTION_SEND_MULTIPLE for PDF, images and plain text, declared by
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

    OnActivityEntersForeground {
      appContext.currentActivity?.intent?.let { captureShare(it) }
    }

    OnNewIntent { intent ->
      captureShare(intent)
    }

    /** The pending shared receipt ({ uris, images, text }), or null. Cleared once read. */
    AsyncFunction("getSharedReceipt") {
      synchronized(pendingLock) {
        val payload = pendingShare
        pendingShare = null
        payload
      }
    }

    /**
     * The lines of text on a picture, with their place in it. Recognised on
     * the phone. JavaScript puts them back into rows (src/import/screenshot.ts).
     */
    AsyncFunction("extractImageText") { uri: String ->
      val ctx = appContext.reactContext?.applicationContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No app context.", null)
      recognize(InputImage.fromFilePath(ctx, Uri.parse(uri)))
    }

    // Some wallets export the entire receipt as one picture inside a PDF.
    AsyncFunction("extractReceiptPage") { uri: String ->
      val ctx = appContext.reactContext?.applicationContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No app context.", null)
      val fd = ctx.contentResolver.openFileDescriptor(Uri.parse(uri), "r")
        ?: throw CodedException("ERR_PDF_OPEN", "Could not open the receipt.", null)
      fd.use { descriptor ->
        PdfRenderer(descriptor).use { renderer ->
          require(renderer.pageCount == 1)
          renderer.openPage(0).use { page ->
            val scale = 1800.0 / maxOf(page.width, page.height)
            val bitmap = Bitmap.createBitmap(
              (page.width * scale).toInt().coerceIn(1, 1800),
              (page.height * scale).toInt().coerceIn(1, 1800), Bitmap.Config.ARGB_8888
            )
            try {
              bitmap.eraseColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              recognize(InputImage.fromBitmap(bitmap, 0))
            } finally {
              bitmap.recycle()
            }
          }
        }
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

  private fun recognize(image: InputImage): List<Map<String, Any>> {
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      return Tasks.await(recognizer.process(image)).textBlocks.flatMap { it.lines }.mapNotNull { line ->
        line.boundingBox?.let {
          mapOf("text" to line.text, "left" to it.left, "top" to it.top, "right" to it.right, "bottom" to it.bottom)
        }
      }
    } catch (e: ExecutionException) {
      throw CodedException("ERR_IMAGE_READ", "The text on this picture could not be read.", e)
    } finally {
      recognizer.close()
    }
  }

  private fun captureShare(intent: Intent) {
    if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return
    val ctx = appContext.reactContext?.applicationContext ?: appContext.currentActivity ?: return
    val clip = runCatching { intent.clipData }.getOrNull()
    val text = runCatching {
      (intent.getCharSequenceExtra(Intent.EXTRA_TEXT) ?: clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text)
        ?.toString()?.takeIf { it.isNotBlank() }
    }.getOrNull()
    val streams = runCatching { sharedUris(intent) }.getOrDefault(emptyList())
    val clips = clip?.let { data ->
      (0 until minOf(data.itemCount, MAX_SHARED_FILES + 1)).mapNotNull { data.getItemAt(it).uri }
    }.orEmpty()
    val files = (streams + clips).distinct()
    val (images, documents) = files.filter { it.scheme == "content" }.take(MAX_SHARED_FILES)
      .partition { isImage(ctx, it, intent.type) }
    val copiedDocuments = documents.mapNotNull { copyToCache(ctx, it) }
    val copiedImages = images.mapNotNull { copyToCache(ctx, it) }
    val copied = copiedDocuments.size + copiedImages.size
    val failed = copied < files.size || (copied == 0 && text == null)
    synchronized(pendingLock) {
      pendingShare = mapOf(
        "failed" to failed,
        "uris" to copiedDocuments,
        "images" to copiedImages,
        "text" to text,
      )
    }
    // Consume the intent so a recreation does not import the same share twice.
    intent.action = Intent.ACTION_MAIN
    appContext.currentActivity?.intent = Intent(Intent.ACTION_MAIN)
    runCatching { sendEvent(EVENT_SHARED_RECEIPT, mapOf<String, Any?>()) }
  }

  /** By the file's own type; the intent may only give a mixed one for several files. */
  private fun isImage(ctx: Context, uri: Uri, intentType: String?): Boolean {
    val type = runCatching { ctx.contentResolver.getType(uri) }.getOrNull()
    return when {
      type == "application/pdf" -> false
      type?.startsWith("image/") == true -> true
      else -> intentType?.startsWith("image/") == true
    }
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
    val out = File(dir, "receipt-${System.currentTimeMillis()}-${uri.hashCode()}")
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

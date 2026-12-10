package np.kharcha.pdftext

import android.net.Uri
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException

/**
 * Reads the text of a PDF the user picked (a bank or wallet statement) so
 * the import screen can show rows for the user to check. Offline; the text
 * is returned to JavaScript only for that preview and is never stored here.
 */
class KharchaPdfTextModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KharchaPdfText")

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

  private companion object {
    const val MAX_PAGES = 200
  }
}

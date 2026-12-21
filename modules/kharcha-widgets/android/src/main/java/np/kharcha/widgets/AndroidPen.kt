package np.kharcha.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build

/** Draws on a bitmap, in dp. */
class AndroidPen private constructor(private val canvas: Canvas, private val fonts: Map<Weight, Typeface>) : Pen {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)

  private fun ink(color: Int, alpha: Float = 1f) = paint.apply {
    reset()
    flags = Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG
    this.color = color
    this.alpha = (alpha * 255).toInt()
  }

  private fun path(steps: List<Step>) = Path().apply {
    for (s in steps) when (s) {
      is Step.Move -> moveTo(s.x, s.y)
      is Step.Line -> lineTo(s.x, s.y)
      is Step.Curve -> quadTo(s.cx, s.cy, s.x, s.y)
      Step.Close -> close()
    }
  }

  override fun fill(path: List<Step>, color: Int, alpha: Float) = canvas.drawPath(path(path), ink(color, alpha))

  override fun line(path: List<Step>, color: Int, width: Float, alpha: Float, dash: FloatArray?) {
    val p = ink(color, alpha)
    p.style = Paint.Style.STROKE
    p.strokeWidth = width
    p.strokeCap = Paint.Cap.ROUND
    p.strokeJoin = Paint.Join.ROUND
    if (dash != null) p.pathEffect = DashPathEffect(dash, 0f)
    canvas.drawPath(path(path), p)
  }

  override fun circle(x: Float, y: Float, radius: Float, color: Int, alpha: Float) = canvas.drawCircle(x, y, radius, ink(color, alpha))

  override fun box(x: Float, y: Float, width: Float, height: Float, radius: Float, color: Int) =
    canvas.drawRoundRect(x, y, x + width, y + height, radius, radius, ink(color))

  override fun shade(x: Float, y: Float, width: Float, height: Float, top: Int, bottom: Int, fromY: Float, toY: Float) {
    val p = ink(top)
    p.shader = LinearGradient(0f, fromY, 0f, toY, top, bottom, Shader.TileMode.CLAMP)
    canvas.drawRect(x, y, x + width, y + height, p)
  }

  private fun type(size: Float, weight: Weight, color: Int = 0) = ink(color).apply {
    typeface = fonts.getValue(weight)
    textSize = size
  }

  override fun text(text: String, x: Float, baseline: Float, size: Float, color: Int, weight: Weight) =
    canvas.drawText(text, x, baseline, type(size, weight, color))

  override fun widthOf(text: String, size: Float, weight: Weight): Float = type(size, weight).measureText(text)

  override fun within(x: Float, y: Float, width: Float, height: Float, dx: Float, dy: Float, sx: Float, sy: Float, block: () -> Unit) {
    val before = canvas.save()
    canvas.clipRect(x, y, x + width, y + height)
    canvas.translate(dx, dy)
    canvas.scale(sx, sy)
    block()
    canvas.restoreToCount(before)
  }

  companion object {
    /** Sharp enough for any phone, and small enough for what Android lets a widget send. */
    private const val MAX_DENSITY = 3f
    private const val RADIUS = 26f
    private var fonts: Map<Weight, Typeface>? = null

    private fun fontsOf(context: Context) = fonts ?: mapOf(
      Weight.SEMIBOLD to Typeface.createFromAsset(context.assets, "kharcha-widgets/semibold.ttf"),
      Weight.BOLD to Typeface.createFromAsset(context.assets, "kharcha-widgets/bold.ttf"),
    ).also { fonts = it }

    /** A picture [width] by [height] dp. With [rounded] it gets the corners the launcher uses. */
    fun picture(context: Context, width: Float, height: Float, rounded: Boolean, draw: (Pen) -> Unit): Bitmap {
      val screen = context.resources.displayMetrics.density
      val density = minOf(screen, MAX_DENSITY)
      val bitmap = Bitmap.createBitmap(maxOf(1, (width * density).toInt()), maxOf(1, (height * density).toInt()), Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      canvas.scale(density, density)
      draw(AndroidPen(canvas, fontsOf(context)))
      if (rounded) {
        val radius = if (Build.VERSION.SDK_INT >= 31)
          context.resources.getDimension(android.R.dimen.system_app_widget_background_radius) / screen else RADIUS
        val outside = Path().apply {
          fillType = Path.FillType.INVERSE_WINDING
          addRoundRect(0f, 0f, width, height, radius, radius, Path.Direction.CW)
        }
        canvas.drawPath(outside, Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) })
      }
      return bitmap
    }
  }
}

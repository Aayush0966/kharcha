package np.kharcha.widgets

enum class Weight { SEMIBOLD, BOLD }

/** The few drawing steps the widgets need. Sizes are in dp; [AndroidPen] draws them on a bitmap. */
interface Pen {
  fun fill(path: List<Step>, color: Int, alpha: Float = 1f)
  fun line(path: List<Step>, color: Int, width: Float, alpha: Float = 1f, dash: FloatArray? = null)
  fun circle(x: Float, y: Float, radius: Float, color: Int, alpha: Float = 1f)
  fun box(x: Float, y: Float, width: Float, height: Float, radius: Float, color: Int)
  /** A rectangle shaded from [top] at [fromY] to [bottom] at [toY]. */
  fun shade(x: Float, y: Float, width: Float, height: Float, top: Int, bottom: Int, fromY: Float, toY: Float)
  /** [x] is the left edge of the text; [baseline] the line it stands on. */
  fun text(text: String, x: Float, baseline: Float, size: Float, color: Int, weight: Weight)
  fun widthOf(text: String, size: Float, weight: Weight): Float
  /** Draws [block] moved and scaled, clipped to the given box of the current space. */
  fun within(x: Float, y: Float, width: Float, height: Float, dx: Float, dy: Float, sx: Float, sy: Float, block: () -> Unit)
}

/** One absolute step of an outline. */
sealed interface Step {
  data class Move(val x: Float, val y: Float) : Step
  data class Line(val x: Float, val y: Float) : Step
  data class Curve(val cx: Float, val cy: Float, val x: Float, val y: Float) : Step
  data object Close : Step
}

/** Reads the part of the SVG path syntax the lake is drawn with: M L H V Q T Z and their relative forms. */
fun outline(d: String): List<Step> {
  val tokens = Regex("[A-Za-z]|-?(?:\\d+\\.?\\d*|\\.\\d+)").findAll(d).map { it.value }.toList()
  val out = ArrayList<Step>()
  var i = 0
  var x = 0f; var y = 0f; var startX = 0f; var startY = 0f; var cx = 0f; var cy = 0f
  var command = 'M'
  fun next() = tokens[i++].toFloat()
  while (i < tokens.size) {
    if (tokens[i][0].isLetter()) command = tokens[i++][0]
    val relative = command.isLowerCase()
    val ox = if (relative) x else 0f
    val oy = if (relative) y else 0f
    when (command.uppercaseChar()) {
      'M' -> { x = ox + next(); y = oy + next(); startX = x; startY = y; out += Step.Move(x, y); command = if (relative) 'l' else 'L'; cx = x; cy = y }
      'L' -> { x = ox + next(); y = oy + next(); out += Step.Line(x, y); cx = x; cy = y }
      'H' -> { x = ox + next(); out += Step.Line(x, y); cx = x; cy = y }
      'V' -> { y = oy + next(); out += Step.Line(x, y); cx = x; cy = y }
      'Q' -> { cx = ox + next(); cy = oy + next(); x = ox + next(); y = oy + next(); out += Step.Curve(cx, cy, x, y) }
      'T' -> { cx = 2 * x - cx; cy = 2 * y - cy; x = ox + next(); y = oy + next(); out += Step.Curve(cx, cy, x, y) }
      'Z' -> { x = startX; y = startY; out += Step.Close; cx = x; cy = y }
      else -> error("Unsupported path command $command")
    }
  }
  return out
}

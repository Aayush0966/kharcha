package np.kharcha.widgets

/** What the widgets show. Every word is written by the app (src/services/widgets.ts). */
data class BudgetView(val label: String, val amount: String, val detail: String, val short: String, val sun: Float, val over: Boolean)
data class WeekView(val amount: String, val bars: List<Bar>) { data class Bar(val letter: String, val height: Float) }
data class GoalView(val name: String, val detail: String, val short: String, val percent: String, val progress: Float)

/** The app's lake at dawn and at night: the same colours as src/ui/Lakeside.tsx. */
private class Scene(val sky: Int, val haze: Int, val far: Int, val mid: Int, val near: Int, val pine: Int, val lake: Int, val snow: Int, val sun: Int, val ink: Int, val soft: Int)

private fun rgb(value: Long) = (0xFF000000 or value).toInt()

private val DAWN = Scene(rgb(0xF5F1DF), rgb(0xF8D3A5), rgb(0x99AFA2), rgb(0x5E8B80), rgb(0x346959), rgb(0x164A3D), rgb(0xA7C9BB), rgb(0xFFFAEB), rgb(0xEF9962), rgb(0x193C32), rgb(0x375252))
private val NIGHT = Scene(rgb(0x132B30), rgb(0x476A67), rgb(0x64807E), rgb(0x3B635F), rgb(0x254F47), rgb(0x102F29), rgb(0x345F58), rgb(0xBED8CD), rgb(0xF7DFA6), rgb(0xF3F1E7), rgb(0xC9D8D2))

/** Cards without a picture behind the words: the app's paper by day and by night. */
private class Paper(val card: Int, val ink: Int, val soft: Int, val muted: Int, val today: Int, val spent: Int, val spentTint: Int, val received: Int, val receivedTint: Int, val moved: Int, val movedTint: Int)

private val DAY_PAPER = Paper(rgb(0xFFFFFF), rgb(0x193C32), rgb(0x375252), rgb(0x516565), rgb(0xD9743A), rgb(0x88390D), rgb(0xFFEACF), rgb(0x075C56), rgb(0xCDEFE2), rgb(0x286078), rgb(0xE2EBF0))
private val NIGHT_PAPER = Paper(rgb(0x1B2D26), rgb(0xFBF9EF), rgb(0xC1C5CD), rgb(0xA6BDB9), rgb(0xF2B248), rgb(0xF2B248), rgb(0x33270F), rgb(0x8FE6CF), rgb(0x143E39), rgb(0xA3D3E6), rgb(0x203945))

private val FAR = outline("M0 236 28 214 44 222 62 213 89 235 117 221 137 237 174 208 184 211 201 198 213 211 222 207 248 224 268 216 290 229 320 211 335 218 363 193 400 224V290H0Z")
private val SNOW = outline("m143 232 31-24 10 3 17-13 12 13 9-4 26 17-26-10-3 6-11-8-7 7-4-13-12 12-10-5-12 10-4-1ZM335 218l28-25 26 23-23-12-5 6-2-7Z")
private val MID = outline("M0 218 37 234 56 233 82 249 107 244 126 250 148 237 182 251 216 232 232 236 251 226 274 241 295 238 312 243 348 226 365 229 400 211V285H0Z")
private val NEAR = outline("M0 224Q42 229 86 254T175 267L215 279H0ZM400 226Q372 230 350 246T285 263L243 277H400Z")
private val SHORE = outline("M0 246 22 253 46 255 75 267 125 274 180 278H0ZM400 249 377 255 348 264 302 273 266 278H400Z")
private val BANKS = outline("M0 277Q33 278 58 291T137 316L188 335H0ZM400 282Q365 293 349 305T276 334H400Z")
private val FIR = outline("M0 0-3 6-1.6 6-5 12-2.5 12-6 19-1 18-1 22H1V18L6 19 2.5 12 5 12 1.6 6 3 6Z")
private val HULL = outline("M-15 0q15 4 30-1l-5 6h-20Z")
private val MAINSAIL = outline("M0 -1v-20l13 17Z")
private val JIB = outline("M-2 -2v-14l-9 12Z")
private val ARROW_UP = outline("M6 18L18 6M8 6H18V16")
private val ARROW_DOWN = outline("M18 6L6 18M6 8V18H16")
private val ARROWS = outline("M5 8.5h13l-3.5-3.5M19 15.5H6l3.5 3.5")
private val HULL_BROWN = rgb(0x744634)

/** Where the words sit. A wide widget has at least this width in dp. */
private const val WIDE = 230f
/** Below this height a wide widget leaves out its last line, so the words stay on the sky. */
private const val SHORT = 130f

/**
 * Draws the four widgets at any size. No Android types, so the same drawing
 * can be checked off a phone.
 */
class WidgetArt(private val pen: Pen, private val night: Boolean) {
  private val scene = if (night) NIGHT else DAWN
  private val paper = if (night) NIGHT_PAPER else DAY_PAPER

  /** The sun sets behind the hills as the budget is spent. */
  fun budget(view: BudgetView, w: Float, h: Float) {
    if (w >= WIDE) {
      val s = if (view.over) NIGHT else scene
      val lines = listOf(Line(view.label, 13f, s.soft, Weight.SEMIBOLD), Line(view.amount, 31f, s.ink, Weight.BOLD), Line(view.detail, 13f, s.soft, Weight.SEMIBOLD))
        .take(if (h < SHORT) 2 else 3)
      hills(s, view.sun.takeUnless { view.over }, w, h, top = 96f, bottom = 288f, clearOf = 15 + heightOf(lines))
      words(lines, 18f, 15f, w - 36, h)
    } else {
      val picture = pictureHeight(h)
      val s = if (view.over) NIGHT else scene
      pen.box(0f, 0f, w, h, 0f, paper.card)
      hills(s, view.sun.takeUnless { view.over }, w, picture, top = 176f, bottom = 271f, sunTop = 190f)
      words(listOf(Line(view.label, 12f, paper.soft, Weight.SEMIBOLD), Line(view.amount, 23f, paper.ink, Weight.BOLD), Line(view.short, 12f, paper.muted, Weight.SEMIBOLD)), 14f, picture + 9, w - 28, h)
    }
  }

  /** The boat crosses the lake to the flag as the goal fills up. */
  fun goal(view: GoalView, w: Float, h: Float) {
    if (w >= WIDE) {
      val lines = listOf(Line(view.name, 17f, scene.ink, Weight.BOLD), Line(view.detail, 13f, scene.soft, Weight.SEMIBOLD)).take(if (h < SHORT) 1 else 2)
      lake(view.progress, w, h, maxOf(h * 0.51f, 14 + heightOf(lines) + 28), 1f)
      val size = 25f
      val room = pen.widthOf(view.percent, size, Weight.BOLD)
      pen.text(view.percent, w - 18 - room, 14 + size, size, scene.ink, Weight.BOLD)
      words(lines, 18f, 14f, w - 48 - room, h)
    } else {
      val picture = pictureHeight(h)
      pen.box(0f, 0f, w, h, 0f, paper.card)
      lake(view.progress, w, picture, picture * 0.45f, 0.8f)
      words(listOf(Line(view.name, 12f, paper.soft, Weight.SEMIBOLD), Line(view.percent, 23f, paper.ink, Weight.BOLD), Line(view.short, 12f, paper.muted, Weight.SEMIBOLD)), 14f, picture + 9, w - 28, h)
    }
  }

  fun week(view: WeekView, accent: Int, w: Float, h: Float) {
    pen.box(0f, 0f, w, h, 0f, paper.card)
    val end = words(listOf(Line("Last 7 days", 12f, paper.soft, Weight.SEMIBOLD), Line(view.amount, 23f, paper.ink, Weight.BOLD)), 14f, 12f, w - 28, h)
    val letters = h - 13
    val room = letters - 15 - (end + 8)
    if (room < 12 || view.bars.isEmpty()) return
    val slot = (w - 22) / view.bars.size
    val width = minOf(slot * 0.55f, 18f)
    view.bars.forEachIndexed { i, bar ->
      val today = i == view.bars.lastIndex
      val middle = 11 + slot * (i + 0.5f)
      val height = maxOf(5f, bar.height * room)
      pen.box(middle - width / 2, letters - 15 - height, width, height, minOf(4f, height / 2), if (today) paper.today else accent)
      val weight = if (today) Weight.BOLD else Weight.SEMIBOLD
      pen.text(bar.letter, middle - pen.widthOf(bar.letter, 11f, weight) / 2, letters, 11f, if (today) paper.ink else paper.muted, weight)
    }
  }

  /** One of the three buttons. They are separate pictures, so each can be tapped. */
  fun button(kind: String, label: String, w: Float, h: Float) {
    val (color, tint, icon) = when (kind) {
      "income" -> Triple(paper.received, paper.receivedTint, ARROW_DOWN)
      "transfer" -> Triple(paper.moved, paper.movedTint, ARROWS)
      else -> Triple(paper.spent, paper.spentTint, ARROW_UP)
    }
    pen.box(0f, 0f, w, h, 18f, tint)
    val size = fit(label, 13f, Weight.BOLD, w - 34)
    val text = pen.widthOf(label, size, Weight.BOLD)
    val left = (w - 17 - 6 - text) / 2
    pen.within(0f, 0f, w, h, left, h / 2 - 8.5f, 17f / 24, 17f / 24) { pen.line(icon, color, 2f) }
    pen.text(label, left + 23, h / 2 + size * 0.36f, size, color, Weight.BOLD)
  }

  /** The card behind the three buttons. */
  fun tray(w: Float, h: Float) = pen.box(0f, 0f, w, h, 0f, paper.card)

  // -- Words ----------------------------------------------------------------

  private class Line(val text: String, val size: Float, val color: Int, val weight: Weight)

  private fun fit(text: String, size: Float, weight: Weight, room: Float): Float =
    minOf(size, size * room / maxOf(pen.widthOf(text, size, weight), 1f))

  /** Stacks lines from [top], shrinking a long one and leaving out what has no room. Returns the end. */
  private fun words(lines: List<Line>, x: Float, top: Float, room: Float, h: Float): Float {
    var y = top
    for (line in lines) {
      val height = line.size * 1.32f
      if (y + height > h - 6) break
      val size = fit(line.text, line.size, line.weight, room)
      pen.text(line.text, x, y + height * 0.5f + size * 0.36f, size, line.color, line.weight)
      y += height
    }
    return y
  }

  private fun heightOf(lines: List<Line>) = lines.fold(0f) { sum, line -> sum + line.size * 1.32f }

  /** Leaves room for the three lines under the picture. */
  private fun pictureHeight(h: Float) = maxOf(0f, h - 86)

  // -- The lake ---------------------------------------------------------------

  private fun ridges(s: Scene) {
    pen.fill(FAR, s.far)
    pen.fill(SNOW, s.snow)
    pen.fill(MID, s.mid)
    pen.fill(NEAR, s.near)
    pen.fill(SHORE, s.pine, 0.83f)
  }

  /** The hills between [top] and [bottom] of the 400-wide picture, filling the box. The sun is right of the middle. */
  private fun hills(s: Scene, sun: Float?, w: Float, h: Float, top: Float, bottom: Float, sunTop: Float = 128f, clearOf: Float = 0f) {
    if (h <= 0) return
    val scale = maxOf(w / 400, h / (bottom - top))
    val dx = (w - 400 * scale) * 0.86f
    // On a short widget the hills sink out of the way of the words.
    val dy = maxOf(h - bottom * scale, clearOf - PEAKS * scale)
    pen.within(0f, 0f, w, h, dx, dy, scale, scale) {
      pen.shade(0f, -200f, 400f, 550f, s.sky, s.haze, 160f, 290f)
      if (sun != null) {
        val y = SUNSET - (SUNSET - sunTop) * sun
        pen.circle(318f, y, 39f, s.sun, 0.16f)
        pen.circle(318f, y, 28f, s.sun)
      }
      ridges(s)
      pen.shade(0f, 277f, 400f, 73f, s.lake, s.mid, 277f, 350f)
      pen.fill(BANKS, s.pine)
    }
  }

  private fun lake(progress: Float, w: Float, h: Float, shore: Float, size: Float) {
    if (h <= 0) return
    val s = scene
    val depth = h - shore
    pen.within(0f, 0f, w, h, 0f, 0f, 1f, 1f) {
      pen.shade(0f, 0f, w, shore + 4, s.sky, s.haze, shore * 0.3f, shore)
      val sx = w / 400
      val sy = 0.42f * maxOf(sx, 0.8f)
      pen.within(0f, 0f, w, h, 0f, shore - 277 * sy, sx, sy) { ridges(s) }
      pen.shade(0f, shore, w, depth, s.lake, s.mid, shore, h)
      for ((x, y, length) in listOf(Triple(0.30f, 0.11f, 0.12f), Triple(0.52f, 0.15f, 0.09f), Triple(0.66f, 0.1f, 0.06f), Triple(0.20f, 0.88f, 0.10f), Triple(0.50f, 0.82f, 0.08f))) {
        pen.line(listOf(Step.Move(x * w, shore + y * depth), Step.Line((x + length) * w, shore + y * depth)), s.snow, 1.4f, 0.45f)
      }
      val flagY = shore + depth * 0.42f
      pen.fill(farBank(w, h, shore, flagY), s.pine)
      pen.line(listOf(Step.Move(0.9f * w, flagY + 5), Step.Line(0.9f * w, flagY + 5 - 26 * size)), s.snow, 2f)
      val flag = flagY + 5 - 26 * size
      pen.fill(listOf(Step.Move(0.9f * w + 1, flag), Step.Line(0.9f * w + 1 + 15 * size, flag + 5 * size), Step.Line(0.9f * w + 1, flag + 10 * size), Step.Close), s.sun)
      pen.fill(nearBank(w, h, shore), s.pine)
      for ((x, up, tall) in listOf(Triple(0.965f, 22f, 1.3f), Triple(0.99f, 14f, 1.1f), Triple(0.02f, 24f, 1.4f), Triple(0.055f, 12f, 1.1f))) {
        pen.within(0f, 0f, w, h, x * w, shore - up * size, tall * size, tall * size) { pen.fill(FIR, s.pine) }
      }
      val from = 0.13f * w
      val boatX = from + 0.67f * w * progress.coerceIn(0f, 1f)
      val boatY = shore + depth * (if (size < 1) 0.4f else 0.36f)
      val wake = boatX - 19 * size
      if (wake > from) pen.line(listOf(Step.Move(from, boatY + 3), Step.Line(wake, boatY + 3)), s.snow, 2f, 0.85f, floatArrayOf(1f, 7f))
      pen.within(0f, 0f, w, h, boatX, boatY, size, size) {
        pen.fill(HULL, HULL_BROWN)
        pen.fill(MAINSAIL, SAIL)
        pen.fill(JIB, SAIL, 0.8f)
      }
    }
  }

  private fun nearBank(w: Float, h: Float, shore: Float) = listOf(
    Step.Move(0f, shore - 2), Step.Curve(0.07f * w, shore + 2, 0.1f * w, shore + (h - shore) * 0.45f),
    Step.Curve(0.13f * w, shore + (h - shore) * 0.9f, 0.16f * w, h), Step.Line(0f, h), Step.Close,
  )

  private fun farBank(w: Float, h: Float, shore: Float, y: Float) = listOf(
    Step.Move(w, shore - 3), Step.Curve(0.95f * w, shore + 3, 0.92f * w, y - 2), Step.Curve(0.90f * w, y + 5, 0.865f * w, y + 7),
    Step.Curve(0.83f * w, y + 9, 0.86f * w, y + 13), Step.Curve(0.93f * w, y + 22, 0.95f * w, h), Step.Line(w, h), Step.Close,
  )

  private companion object {
    /** The last sliver of sun above the ridge. */
    const val SUNSET = 236f
    /** The highest point of the hills on the left, where the words are. */
    const val PEAKS = 206f
    val SAIL = rgb(0xFFFAEB)
  }
}

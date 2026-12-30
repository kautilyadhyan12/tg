package expo.modules.screenturn

// Which way up the app is held (ROADMAP Stage 5 21h-iii-a). Plain Kotlin with no Android in it, so the laptop checks it
// (`apps/mobile/tools/check-kotlin.ps1 screen-way`).

/** Android's own line for a big screen: from a whole screen whose shorter side is this long, in density-free pixels,
 *  Android 16 ignores an app's upright lock (Google Play's note on version 487003), and Android's sw600dp is a tablet. */
const val BIG_SCREEN_SHORT_SIDE = 600

/** Whether the app stays upright on a whole screen this size: a phone, a folding phone closed and a flip phone do; a
 *  tablet, an opened folding phone and a laptop turn with the hand. The whole screen, never the app's window, so split
 *  screen on a tablet does not lock it. A size not known yet keeps it upright, as the app always was. */
fun keepsUpright(widthPx: Int, heightPx: Int, density: Float): Boolean {
  if (widthPx <= 0 || heightPx <= 0 || !(density > 0f) || density.isInfinite()) return true
  return minOf(widthPx, heightPx) / density < BIG_SCREEN_SHORT_SIDE
}

/** How the app's screen is held: upright, on its side with the phone's top to the left or to the right, or any way the person
 *  holds it (a big screen). */
enum class Hold { UPRIGHT, LEFT, RIGHT, FREE }

/** How the app is held on a whole screen this size while the camera screen asks for `asked` ("upright", "left", "right"; null while
 *  no camera screen is on) (53q-i): a big screen is free as ever, whatever is asked; a phone is upright, but on its side while the
 *  camera screen asks for that. Anything else asked is upright. */
fun holdFor(widthPx: Int, heightPx: Int, density: Float, asked: String?): Hold = when {
  !keepsUpright(widthPx, heightPx, density) -> Hold.FREE
  asked == "left" -> Hold.LEFT
  asked == "right" -> Hold.RIGHT
  else -> Hold.UPRIGHT
}

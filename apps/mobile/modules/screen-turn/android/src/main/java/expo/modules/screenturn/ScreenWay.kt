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

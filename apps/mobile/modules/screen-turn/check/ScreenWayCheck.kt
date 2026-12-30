package expo.modules.screenturn

// Which way up the app is held, checked on the laptop (ROADMAP Stage 5 21h-iii-a) by
// `apps/mobile/tools/check-kotlin.ps1 screen-way`: the real ScreenWay.kt, no phone and no Android. Not built into the app.
//
// The worst thing it could do to a person: every phone member's app turns on its side when they tilt the phone. So that
// comes first: every phone, folding phone closed and flip phone stays upright. Then: every tablet, opened folding phone
// and laptop turns. The sizes are not this file's: each is a screen from Android's own list of devices (the emulator's,
// `sdklib/devices/devices.xml` and `nexus.xml` of Android's command-line tools, read 2026-12-19), Kd's own phone as
// `adb shell wm size` and `wm density` read it, and the shapes CLAUDE.md tries every phone screen at.

import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean) {
  println("${if (ok) "PASS" else "FAIL"}  $name")
  if (!ok) failed += 1
}

/** A screen: its pixels, and its dots per inch as Android names them (`density` is dpi / 160). */
private class Screen(val name: String, val width: Int, val height: Int, val dpi: Int)

private val UPRIGHT = listOf(
  Screen("Kd's moto g35 (wm size 1080x2400, wm density 400)", 1080, 2400, 400),
  Screen("Small Phone (720x1280, xhdpi)", 720, 1280, 320),
  Screen("Medium Phone (1080x2400, 420dpi)", 1080, 2400, 420),
  Screen("Pixel 7 Pro (1440x3120, 560dpi)", 1440, 3120, 560),
  Screen("Pixel 3 (1080x2160, 440dpi)", 1080, 2160, 440),
  Screen("7.6\" Fold-in, closed (884x2208, 420dpi)", 884, 2208, 420),
  Screen("6.7\" Horizontal Fold-in, a flip phone (1080x2636, xxhdpi)", 1080, 2636, 480),
  Screen("CLAUDE.md's small phone (720x1520 at 320)", 720, 1520, 320),
  // Turned on its side, a phone is still a phone.
  Screen("Medium Phone on its side (2400x1080, 420dpi)", 2400, 1080, 420),
  // A hair under Android's line: still a phone's.
  Screen("599 density-free pixels across (1198x1920 at 320)", 1198, 1920, 320),
)

private val TURNS = listOf(
  Screen("7.6\" Fold-in, opened (1768x2208, 420dpi)", 1768, 2208, 420),
  Screen("8\" Fold-out (2200x2480, 420dpi)", 2200, 2480, 420),
  Screen("CLAUDE.md's opened folding phone (1812x2176 at 420)", 1812, 2176, 420),
  Screen("Pixel Tablet (2560x1600, xhdpi)", 2560, 1600, 320),
  Screen("Medium Tablet held upright (1600x2560, xhdpi)", 1600, 2560, 320),
  Screen("Pixel C (2560x1800, xhdpi)", 2560, 1800, 320),
  Screen("10.1\" WXGA tablet (1280x800, mdpi)", 1280, 800, 160),
  // Exactly on Android's line: a tablet (sw600dp).
  Screen("7\" WSVGA tablet (1024x600, mdpi)", 1024, 600, 160),
  Screen("Small Desktop (1366x768, mdpi)", 1366, 768, 160),
)

fun main() {
  for (s in UPRIGHT) check("upright: ${s.name}", keepsUpright(s.width, s.height, s.dpi / 160f))
  for (s in TURNS) check("turns: ${s.name}", !keepsUpright(s.width, s.height, s.dpi / 160f))
  // A size not known yet is never a reason to turn: the app stays as it always was.
  check("upright: no width yet", keepsUpright(0, 2400, 2.625f))
  check("upright: no height yet", keepsUpright(1080, 0, 2.625f))
  check("upright: no density yet", keepsUpright(2560, 1600, 0f))
  check("upright: a density that is not a number", keepsUpright(2560, 1600, Float.NaN))
  check("upright: an endless density", keepsUpright(2560, 1600, Float.POSITIVE_INFINITY))
  check("upright: a size below nothing", keepsUpright(-2560, -1600, 2f))
  // The camera screen alone turns a phone (53q-i): on its side only while it asks for that, upright for anything else asked, and
  // a big screen is never held a way by it.
  for (s in UPRIGHT) {
    val hold = { asked: String? -> holdFor(s.width, s.height, s.dpi / 160f, asked) }
    check("no camera, upright: ${s.name}", hold(null) == Hold.UPRIGHT)
    check("the camera asks for each way and gets it: ${s.name}", hold("upright") == Hold.UPRIGHT && hold("left") == Hold.LEFT && hold("right") == Hold.RIGHT)
    check("a word nobody knows is upright: ${s.name}", hold("sideways") == Hold.UPRIGHT && hold("") == Hold.UPRIGHT)
  }
  for (s in TURNS) check("free whatever the camera asks: ${s.name}", listOf(null, "upright", "left", "right").all { holdFor(s.width, s.height, s.dpi / 160f, it) == Hold.FREE })
  println(if (failed == 0) "All passed." else "$failed failed.")
  if (failed > 0) exitProcess(1)
}

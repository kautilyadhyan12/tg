package expo.modules.posecamera

// The fast-core pick's own check (ROADMAP Stage 5 item 53i), run on the laptop by
// `apps/mobile/tools/check-kotlin.ps1 fast-cores`: the real FastCores.kt, no phone and no Android. Not built into the app.
//
// The worst thing it could do to a person: the camera never reads them at all, because the model was given no core, or
// fails on a phone that will not say how strong its cores are. So those come first. Kd's own phone's strengths are as it
// gave them (`adb shell cat /sys/devices/system/cpu/cpu*/cpu_capacity`, 2026-12-01); no other phone was at hand, so the
// other chips are their shapes (how many fast and slow cores), with strengths in the same proportion, and say so.

import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

private fun pick(name: String, strengths: List<Int?>, cores: Int, want: Int) {
  val got = fastCores(strengths, cores, 4)
  check(name, got == want, "$got cores, want $want")
}

fun main() {
  // The worst thing first: never no core, never a failure, whatever the phone says.
  pick("a phone that names no core: as before 53i, four", emptyList(), 8, 4)
  pick("a phone that will not say one core's strength: as before 53i, four", listOf(377, 377, null, 377, 1022, 1022, 1022, 1024), 8, 4)
  pick("a phone that says nought for a core: as before 53i, four", listOf(0, 0, 0, 0, 1024, 1024, 1024, 1024), 8, 4)
  pick("a phone with two cores that will not say: both", listOf(null, null), 2, 2)
  pick("a phone with one core: one", listOf(1024), 1, 1)
  check("a most of none is refused", runCatching { fastCores(listOf(1024), 1, 0) }.isFailure, "fastCores(most = 0)")

  // Kd's moto g35, as it said: four slow at 377, four fast at 1022 to 1024. The same four as since 51b-ii.
  pick("Kd's moto g35 (377 x4, 1022 x3, 1024): its four fast cores", listOf(377, 377, 377, 377, 1022, 1022, 1022, 1024), 8, 4)

  // Shapes of other chips (not measured here).
  pick("two fast, six slow (many cheaper phones; not measured on one): the two fast", listOf(380, 380, 380, 380, 380, 380, 1024, 1024), 8, 2)
  pick("one fastest, three fast, four slow: four", listOf(400, 400, 400, 400, 900, 900, 900, 1024), 8, 4)
  pick("one fastest, five middle at 60%, two slow: at most four", listOf(300, 300, 620, 620, 620, 620, 620, 1024), 8, 4)
  pick("eight of one kind: at most four", List(8) { 1024 }, 8, 4)
  pick("one fast, seven slow: the one fast", listOf(350, 350, 350, 350, 350, 350, 350, 1024), 8, 1)
  pick("a core at exactly half the strongest counts as fast", listOf(512, 512, 1024, 1024), 4, 4)
  pick("a core just under half does not", listOf(511, 511, 1024, 1024), 4, 2)

  println(if (failed == 0) "All passed." else "$failed failed.")
  exitProcess(if (failed == 0) 0 else 1)
}

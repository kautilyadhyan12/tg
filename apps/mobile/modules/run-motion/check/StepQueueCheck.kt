package expo.modules.runmotion

// The step queue's own check (ROADMAP Stage 5 item 37v, the second running hunt's B4), run on the laptop by
// apps/mobile/tools/check-step-queue.ps1: the real StepQueue.kt, compiled with the Kotlin compiler Gradle already keeps,
// no phone and no Android. Not built into the app (only android/src is). The app reads a gap of ten seconds or more
// between two readings as a stand (src/screens/running/indoorSteps.ts), so a queue that fills while nobody looks must keep
// its first reading, its last total, and every stand at its length, and make no new gap of ten seconds.

import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

private data class Reading(val at: Double, val steps: Double)

private fun fill(queue: StepQueue, readings: List<Reading>): List<Reading> {
  for (r in readings) queue.add(r.at, r.steps)
  return queue.take().map { Reading(it.getValue("at") as Double, it.getValue("steps") as Double) }
}

/** One reading a step at `perMinute`, from `from` ms for `seconds`, the counter starting at `total`. */
private fun walk(from: Double, seconds: Int, total: Double, perMinute: Int = 170): List<Reading> {
  val every = 60_000.0 / perMinute
  val count = (seconds * 1000.0 / every).toInt()
  return (1..count).map { Reading(from + it * every, total + it) }
}

private fun gaps(kept: List<Reading>): List<Double> = kept.zipWithNext { a, b -> b.at - a.at }

private fun shape(name: String, readings: List<Reading>, stands: List<Double>) {
  val kept = fill(StepQueue(900), readings)
  val first = readings.first()
  val last = readings.last()
  check("$name: no more than 900 kept", kept.size <= 900, "${readings.size} readings, ${kept.size} kept")
  check("$name: the first reading kept", kept.first() == first, "${kept.first()} against $first")
  check("$name: the last total kept, so every step counts", kept.last() == last, "${kept.last()} against $last")
  check(
    "$name: in order, totals never fall",
    kept.zipWithNext().all { (a, b) -> b.at >= a.at && b.steps >= a.steps },
    "checked ${kept.size - 1} pairs",
  )
  val long = gaps(kept).filter { it >= 10_000.0 }
  check("$name: one gap of ten seconds or more for each stand", long.size == stands.size, "found ${long.map { it / 1000 }} s")
  stands.forEachIndexed { i, stand ->
    val g = long.getOrNull(i) ?: Double.NaN
    check("$name: stand ${i + 1} keeps its length (within 2 s)", g >= stand && g <= stand + 2_000.0, "${g / 1000} s for ${stand / 1000} s")
  }
  // The longest gap that is not one of the stands' (the stands are the longest gaps): a reviewer found this check, as
  // first written, looked only at gaps already under ten seconds and could not fail (37v round one).
  val walking = gaps(kept).sortedDescending().drop(stands.size).firstOrNull() ?: 0.0
  check("$name: no new gap of ten seconds while walking", walking < 10_000.0, "longest ${"%.2f".format(walking / 1000)} s")
}

/** Hours nobody looked: every step, the first and the last are still kept; the gaps then grow past ten seconds, as
 *  StepQueue.kt says. */
private fun unlooked(name: String, readings: List<Reading>) {
  val kept = fill(StepQueue(900), readings)
  check("$name: no more than 900 kept", kept.size <= 900, "${readings.size} readings, ${kept.size} kept")
  check("$name: the first reading kept", kept.first() == readings.first(), "${kept.first()}")
  check("$name: the last total kept, so every step counts", kept.last() == readings.last(), "${kept.last()}")
  check("$name: in order, totals never fall", kept.zipWithNext().all { (a, b) -> b.at >= a.at && b.steps >= a.steps }, "checked ${kept.size - 1} pairs")
  val longest = gaps(kept).maxOrNull() ?: 0.0
  check("$name: the gaps grow evenly, none past half a minute", longest < 30_000.0, "longest ${"%.2f".format(longest / 1000)} s")
}

fun main() {
  // Under the limit: everything handed over as it came, and nothing left after a take.
  val few = StepQueue(900)
  val small = walk(0.0, 60, 8_000.0)
  val got = fill(few, small)
  check("under the limit: every reading handed over", got == small, "${got.size} of ${small.size}")
  check("under the limit: empty after a take", few.size == 0, "${few.size} left")

  // 25 minutes nobody looked: 12 walking, a 2-minute stand, 11 walking.
  val a = walk(0.0, 12 * 60, 8_000.0)
  val b = walk(a.last().at + 120_000.0, 11 * 60, a.last().steps)
  shape("walk, stand, walk", a + b, listOf(120_000.0))

  // The first reading, then a 5-minute stand, then 15 minutes walking: the gap after the first reading is the stand's.
  val start = listOf(Reading(0.0, 8_000.0))
  shape("a stand straight after the first reading", start + walk(300_000.0, 15 * 60, 8_000.0), listOf(300_000.0))

  // Two stands and a slow walk (100 steps a minute) for an hour.
  val p = walk(0.0, 20 * 60, 8_000.0, 100)
  val q = walk(p.last().at + 60_000.0, 20 * 60, p.last().steps, 100)
  val r = walk(q.last().at + 30_000.0, 20 * 60, q.last().steps, 100)
  shape("an hour with two stands", p + q + r, listOf(60_000.0, 30_000.0))

  // Four hours walking, nobody looking (the reviewer's case): 10 to 22.6 s apart at the end.
  unlooked("four hours nobody looked", walk(0.0, 4 * 3600, 8_000.0))

  // Readings handed over at the same moment (a batch) are joined first.
  val batch = (1..1_000).map { Reading(if (it <= 200) 5_000.0 else 5_000.0 + (it - 200) * 400.0, 8_000.0 + it) }
  shape("a batch at one moment, then walking", batch, emptyList())

  println(if (failed == 0) "All passed." else "$failed failed.")
  exitProcess(if (failed == 0) 0 else 1)
}

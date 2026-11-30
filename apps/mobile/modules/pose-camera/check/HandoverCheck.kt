package expo.modules.posecamera

// The hand-over's own check (ROADMAP Stage 5 item 53f, the engine hunt's B3), run on the laptop by
// `apps/mobile/tools/check-kotlin.ps1 handover`: the real Handover.kt, compiled with the Kotlin compiler Gradle already
// keeps, no phone and no Android. Not built into the app (only android/src is).
//
// The worst thing it could do to a person: the camera keeps showing them and never counts again, because an answer that
// never came holds every later picture back. So that comes first. Then the rule in front of the library's live mode as its
// code sets it (one picture read, one waiting, a newer picture throwing the waiting one away with no answer), fed by a
// camera at 24 pictures a second, at the speeds the phone has read at: no picture is copied for nothing, and the model is
// never left waiting for one.

import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

private const val LOST_MS = 500L

/** What one minute in front of the library gave. */
private data class Minute(
  val copied: Int,
  val answers: Int,
  val thrown: Int,
  val meanAge: Double,
  val oldest: Long,
  val longestHeld: Long,
)

/**
 * One minute of camera pictures (24 a second) handed to the library, which reads each in `readMs`. With no hand-over,
 * every picture is copied and handed over, as before 53f. `told` false: the library answers, but the hand-over never
 * hears of it, as if every answer were lost.
 */
private fun minute(readMs: Long, handover: Handover?, told: Boolean = true): Minute {
  var reading = -1L
  var readingEnds = 0L
  var waiting = -1L
  var copied = 0
  var answers = 0
  var thrown = 0
  var ageSum = 0L
  var oldest = 0L
  var lastHanded = 0L
  var longestHeld = 0L
  var k = 0L
  while (true) {
    val picture = k * 1000L / 24L
    if (picture >= 60_000L) break
    k += 1
    // Every answer the library gives before this picture comes, the waiting picture read at once after each.
    while (reading >= 0 && readingEnds <= picture) {
      answers += 1
      val age = readingEnds - reading
      ageSum += age
      if (age > oldest) oldest = age
      if (told) handover?.answered(reading)
      reading = waiting
      waiting = -1L
      if (reading >= 0) readingEnds += readMs
    }
    if (handover != null && !handover.mayHand(picture)) continue
    copied += 1
    if (picture - lastHanded > longestHeld) longestHeld = picture - lastHanded
    lastHanded = picture
    handover?.handed(picture)
    if (reading < 0) {
      reading = picture
      readingEnds = picture + readMs
    } else {
      if (waiting >= 0) thrown += 1
      waiting = picture
    }
  }
  return Minute(copied, answers, thrown, if (answers == 0) 0.0 else ageSum.toDouble() / answers, oldest, longestHeld)
}

fun main() {
  // The worst thing first: answers that never come never stop the camera for good.
  val lost = Handover(2, LOST_MS)
  lost.handed(0L)
  lost.handed(40L)
  check("two out with no answer: the next picture held back", !lost.mayHand(100L), "${lost.outNow} out at 100 ms")
  check("still held back up to the wait", !lost.mayHand(LOST_MS), "${lost.outNow} out at $LOST_MS ms")
  check("past the wait, the first is lost and a picture goes through", lost.mayHand(LOST_MS + 1), "${lost.outNow} out at ${LOST_MS + 1} ms")
  for (readMs in listOf(40L, 95L, 200L)) {
    val never = minute(readMs, Handover(2, LOST_MS), told = false)
    check(
      "every answer lost, reading at $readMs ms: pictures still go through all minute, never held past the wait",
      never.longestHeld <= LOST_MS + 42L && never.copied >= 60_000L / (LOST_MS + 42L),
      "${never.copied} handed over, longest held ${never.longestHeld} ms",
    )
  }

  // The rule on its own.
  val two = Handover(2, LOST_MS)
  check("nothing out: a picture goes through", two.mayHand(0L), "${two.outNow} out")
  two.handed(0L)
  check("one out: a second goes through, to wait", two.mayHand(10L), "${two.outNow} out")
  two.handed(10L)
  check("two out: the third is held back", !two.mayHand(20L), "${two.outNow} out")
  two.answered(0L)
  check("the first answered: a picture goes through again", two.mayHand(30L) && two.outNow == 1, "${two.outNow} out")
  two.handed(30L)
  two.answered(30L)
  check("a later picture answered: the one before it, thrown away, is no longer out", two.outNow == 0, "${two.outNow} out")
  val one = Handover(1, LOST_MS)
  one.handed(0L)
  check("one at most: the second is held back", !one.mayHand(10L), "${one.outNow} out")
  check("a hand-over of none is refused", runCatching { Handover(0, LOST_MS) }.isFailure, "Handover(0, $LOST_MS)")
  check("a wait of none is refused", runCatching { Handover(2, 0L) }.isFailure, "Handover(2, 0)")

  // In front of the library, at the speeds the phone has read at: 25 a second cool, 17 to 20 warm, 5 to 8 with its chip
  // held down (51b-ii, 53a).
  println("read ms | before 53f: copied  answers  thrown  age (mean, oldest) | two out: copied  answers  thrown  age | one out: answers")
  for (readMs in listOf(40L, 50L, 58L, 74L, 95L, 125L, 166L, 200L)) {
    val before = minute(readMs, null)
    val twoOut = minute(readMs, Handover(2, LOST_MS))
    val oneOut = minute(readMs, Handover(1, LOST_MS))
    println(
      "%7d | %6d %8d %7d  %5.0f %4d ms | %6d %8d %7d  %5.0f %4d ms | %6d".format(
        readMs, before.copied, before.answers, before.thrown, before.meanAge, before.oldest,
        twoOut.copied, twoOut.answers, twoOut.thrown, twoOut.meanAge, twoOut.oldest, oneOut.answers,
      ),
    )
    check("reading at $readMs ms, two out: no picture copied for nothing", twoOut.thrown == 0 && twoOut.copied - twoOut.answers <= 2,"${twoOut.copied} copied, ${twoOut.answers} answers, ${twoOut.thrown} thrown")
    check("reading at $readMs ms, two out: as many answers as before", twoOut.answers >= before.answers - 1, "${twoOut.answers} against ${before.answers}")
    check("reading at $readMs ms, two out: the picture read never older than two readings and a picture", twoOut.oldest <= 2 * readMs + 42L, "oldest ${twoOut.oldest} ms")
    // One out leaves the model waiting for the camera after each answer (53a measured it: 11 answers a second where 20
    // were given). A reading of a whole number of camera pictures (125 ms is three) ties.
    val cool = readMs in 50L..95L
    check(
      "reading at $readMs ms, one out: never more answers${if (cool) ", and fewer on a cool or warm phone (why two, not one)" else ""}",
      if (cool) oneOut.answers < before.answers else oneOut.answers <= before.answers,
      "${oneOut.answers} against ${before.answers}",
    )
  }

  println(if (failed == 0) "All passed." else "$failed failed.")
  exitProcess(if (failed == 0) 0 else 1)
}

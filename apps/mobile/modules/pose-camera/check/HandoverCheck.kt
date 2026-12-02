package expo.modules.posecamera

// The hand-over's own check (ROADMAP Stage 5 items 53f and 53i), run on the laptop by
// `apps/mobile/tools/check-kotlin.ps1 handover`: the real Handover.kt, compiled with the Kotlin compiler Gradle already
// keeps, no phone and no Android. Not built into the app (only android/src is).
//
// The worst thing it could do to a person: the camera keeps showing them and never counts again, because an answer that
// never came, or a reading time learnt wrong, holds every later picture back. So that comes first. Then the rule in front
// of the library's live mode as its code sets it (one picture read, one waiting, a newer picture throwing the waiting one
// away with no answer), fed by a camera at 20, 24 and 30 pictures a second, at the speeds the phone has read at: no
// picture copied for nothing, as many answers as 53f's rule gave, and the picture on the screen never older than 53f's
// (younger wherever the model reads slower than the camera films: the hot phone of 53i). The phone's own numbers were
// measured on the phone (spec Part 2 section 12.5, "As measured, the lag"), never here.

import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

private const val LOST_MS = 500L

/** Who decides which pictures are handed over: the real rule, or 53f's, kept here to measure against. */
private interface Gate {
  fun mayHand(now: Long): Boolean
  fun handed(time: Long)
  fun answered(time: Long, at: Long)
}

private class Real(val handover: Handover) : Gate {
  override fun mayHand(now: Long) = handover.mayHand(now)
  override fun handed(time: Long) = handover.handed(time)
  override fun answered(time: Long, at: Long) = handover.answered(time, at)
}

/** 53f's rule as it was merged: two out at most, one out half a second is lost. */
private class TwoOut : Gate {
  private val out = ArrayDeque<Long>()
  override fun mayHand(now: Long): Boolean {
    while (out.isNotEmpty() && now - out.first() > LOST_MS) out.removeFirst()
    return out.size < 2
  }
  override fun handed(time: Long) {
    out.addLast(time)
  }
  override fun answered(time: Long, at: Long) {
    while (out.isNotEmpty() && out.first() <= time) out.removeFirst()
  }
}

/** What one minute in front of the library gave: pictures copied, answers, pictures thrown away by the library, the
 *  longest time with no picture handed over, and how old each answered picture was when its answer came (its middle). */
private data class Minute(val copied: Int, val answers: Int, val thrown: Int, val longestHeld: Long, val age: Long)

/**
 * One minute of camera pictures (`perSecond` a second) handed to the library, which reads each in `readMs` (or, with
 * `uneven`, in turn 20% quicker and 20% slower). With `jumpy`, the camera's gaps between pictures are in turn 60% and 140%
 * of its own (a dim room, a picture the copying thread was too late for: round one's (3)), the same number a second. With
 * no gate, every picture is copied and handed over, as before 53f. `told` false: the library answers, but the gate never
 * hears of it, as if every answer were lost.
 */
private fun minute(perSecond: Int, readMs: Long, gate: Gate?, told: Boolean = true, uneven: Boolean = false, jumpy: Boolean = false): Minute {
  var reading = -1L
  var readingEnds = 0L
  var waiting = -1L
  var copied = 0
  var answers = 0
  var thrown = 0
  var lastHanded = 0L
  var longestHeld = 0L
  val ages = ArrayList<Long>()
  var reads = 0
  fun nextRead(): Long {
    reads += 1
    return if (!uneven) readMs else if (reads % 2 == 0) readMs * 6 / 5 else readMs * 4 / 5
  }
  var k = 0L
  while (true) {
    val picture = if (!jumpy) k * 1000L / perSecond else (k / 2) * 2000L / perSecond + (if (k % 2 == 1L) 600L / perSecond else 0L)
    if (picture >= 60_000L) break
    k += 1
    // Every answer the library gives before this picture comes, the waiting picture read at once after each.
    while (reading >= 0 && readingEnds <= picture) {
      answers += 1
      ages.add(readingEnds - reading)
      if (told) gate?.answered(reading, readingEnds)
      reading = waiting
      waiting = -1L
      if (reading >= 0) readingEnds += nextRead()
    }
    if (gate != null && !gate.mayHand(picture)) continue
    copied += 1
    if (picture - lastHanded > longestHeld) longestHeld = picture - lastHanded
    lastHanded = picture
    gate?.handed(picture)
    if (reading < 0) {
      reading = picture
      readingEnds = picture + nextRead()
    } else {
      if (waiting >= 0) thrown += 1
      waiting = picture
    }
  }
  // The wait after the last picture handed over, to the minute's end, counts too.
  if (60_000L - lastHanded > longestHeld) longestHeld = 60_000L - lastHanded
  ages.sort()
  return Minute(copied, answers, thrown, longestHeld, ages.getOrElse(ages.size / 2) { -1L })
}

fun main() {
  // The worst thing first: answers that never come never stop the camera for good.
  val lost = Handover(2, LOST_MS)
  lost.handed(0L)
  lost.handed(40L)
  check("two out with no answer: the next picture held back", !lost.mayHand(100L), "${lost.outNow} out at 100 ms")
  check("still held back up to the wait", !lost.mayHand(LOST_MS), "${lost.outNow} out at $LOST_MS ms")
  check("past the wait, the first is lost and a picture goes through", lost.mayHand(LOST_MS + 1), "${lost.outNow} out at ${LOST_MS + 1} ms")
  for (perSecond in listOf(20, 30)) {
    for (readMs in listOf(40L, 95L, 200L)) {
      val never = minute(perSecond, readMs, Real(Handover(2, LOST_MS)), told = false)
      check(
        "every answer lost, $perSecond a second, reading at $readMs ms: pictures still go through all minute, never held past the wait",
        never.longestHeld <= LOST_MS + 1000L / perSecond + 1 && never.copied >= 60_000L / (LOST_MS + 1000L / perSecond + 1),
        "${never.copied} handed over, longest held ${never.longestHeld} ms",
      )
    }
  }
  // A reading learnt far too slow (one that took two seconds, five times over) still lets a picture through as soon as
  // the one out is answered.
  val stalled = Handover(2, LOST_MS)
  var t = 0L
  repeat(5) {
    stalled.mayHand(t)
    stalled.handed(t)
    stalled.answered(t, t + 2_000L)
    for (p in t + 50L..t + 2_000L step 50L) stalled.mayHand(p)
    t += 2_050L
  }
  stalled.mayHand(t)
  stalled.handed(t)
  check("readings learnt at two seconds: a second picture is held back while one is out", !stalled.mayHand(t + 50L), "${stalled.outNow} out")
  stalled.answered(t, t + 60L)
  check("and the next picture goes through once it is answered", stalled.mayHand(t + 100L), "${stalled.outNow} out")

  // The rule on its own.
  val two = Handover(2, LOST_MS)
  check("nothing out: a picture goes through", two.mayHand(0L), "${two.outNow} out")
  two.handed(0L)
  check("one out, nothing learnt yet: a second goes through, to wait, as before 53i", two.mayHand(10L), "${two.outNow} out")
  two.handed(10L)
  check("two out: the third is held back", !two.mayHand(20L), "${two.outNow} out")
  two.answered(0L, 25L)
  // Learnt now: a reading of 25 ms, gaps of 10 ms. The one at 10 is read from 25 to 50.
  check("the first answered, the second being read: one that would wait 20 ms is held back, a newer one sure to come first", !two.mayHand(30L) && two.outNow == 1, "${two.outNow} out")
  check("one that would wait 5 ms goes through", two.mayHand(45L) && two.outNow == 1, "${two.outNow} out")
  two.handed(45L)
  two.answered(45L, 70L)
  check("a later picture answered: the one before it, thrown away, is no longer out", two.outNow == 0, "${two.outNow} out")
  // Learnt: readings of 100 ms, a picture every 50 ms. One handed over at 1000 is answered at 1100. (The camera's gaps
  // in this setting are 50 ms, then 40.)
  val hot = Handover(2, LOST_MS)
  for (p in 0L until 1_000L step 50L) {
    hot.mayHand(p)
    if (p % 100L == 0L) {
      hot.handed(p)
      hot.answered(p, p + 100L)
    }
  }
  hot.mayHand(1_000L)
  hot.handed(1_000L)
  check("learnt 100 ms readings and 50 ms pictures: one that would wait 60 ms is held back, a newer one sure to come first", !hot.mayHand(1_040L), "${hot.outNow} out at 1040")
  check("one that would wait 10 ms goes through", hot.mayHand(1_090L), "${hot.outNow} out at 1090")
  val one = Handover(1, LOST_MS)
  one.handed(0L)
  check("one at most: the second is held back", !one.mayHand(10L), "${one.outNow} out")
  check("a hand-over of none is refused", runCatching { Handover(0, LOST_MS) }.isFailure, "Handover(0, $LOST_MS)")
  check("a wait of none is refused", runCatching { Handover(2, 0L) }.isFailure, "Handover(2, 0)")
  val recent = Recent(5)
  check("nothing kept: no least, no most", recent.least() == null && recent.most() == null, "${recent.least()}, ${recent.most()}")
  listOf(50L, 52L, 400L, 49L, 51L).forEach { recent.add(it) }
  check("the least and the most of five", recent.least() == 49L && recent.most() == 400L, "${recent.least()}, ${recent.most()}")
  listOf(100L, 100L, 100L, 100L).forEach { recent.add(it) }
  check("the last five only", recent.least() == 51L && recent.most() == 100L, "${recent.least()}, ${recent.most()}")

  // In front of the library, at the speeds the phone has read at: 48 ms cool, 71 to 80 ms with the camera at 30 or two
  // cores, 98 to 170 ms with its chip held down (53i), 200 ms at the warmest measured (53a).
  println("a second | read ms | before 53f: answers  age | 53f: copied answers thrown  age | 53i: copied answers thrown  age   (j: uneven camera gaps, ~: uneven readings)")
  for (perSecond in listOf(20, 24, 30)) {
    val gap = 1000L / perSecond
    for ((uneven, jumpy) in listOf(false to false, true to false, false to true, true to true)) {
      for (readMs in listOf(30L, 40L, 48L, 58L, 74L, 98L, 125L, 170L, 200L)) {
        val before = minute(perSecond, readMs, null, uneven = uneven, jumpy = jumpy)
        val old = minute(perSecond, readMs, TwoOut(), uneven = uneven, jumpy = jumpy)
        val now = minute(perSecond, readMs, Real(Handover(2, LOST_MS)), uneven = uneven, jumpy = jumpy)
        println(
          "%8d%s | %4d%s | %8d %5d | %6d %7d %6d %5d | %6d %7d %6d %5d".format(
            perSecond, if (jumpy) "j" else " ", readMs, if (uneven) "~" else " ", before.answers, before.age,
            old.copied, old.answers, old.thrown, old.age, now.copied, now.answers, now.thrown, now.age,
          ),
        )
        val at = "$perSecond a second${if (jumpy) " in uneven gaps" else ""}, reading at $readMs ms${if (uneven) " give or take 20%" else ""}"
        check("$at: no picture copied for nothing", now.thrown == 0 && now.copied - now.answers <= 2, "${now.copied} copied, ${now.answers} answers, ${now.thrown} thrown")
        check("$at: at least 97% of 53f's answers", now.answers * 100 >= old.answers * 97, "${now.answers} against ${old.answers}")
        check("$at: the picture shown never older than 53f's", now.age <= old.age, "${now.age} ms against ${old.age} ms")
        // Where the model reads slower than the camera films, a picture used to wait: now it waits under a camera gap.
        if (!uneven && !jumpy && readMs > gap * 3 / 2) {
          check("$at: the picture shown younger than 53f's, by more than half a camera gap", now.age <= old.age - gap / 2, "${now.age} ms against ${old.age} ms")
          check("$at: never older than a reading and a camera gap", now.age <= readMs + gap, "${now.age} ms")
        }
      }
    }
  }

  println(if (failed == 0) "All passed." else "$failed failed.")
  exitProcess(if (failed == 0) 0 else 1)
}

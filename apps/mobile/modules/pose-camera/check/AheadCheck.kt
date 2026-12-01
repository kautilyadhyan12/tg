package expo.modules.posecamera

// The model made ahead, checked on the laptop (ROADMAP Stage 5 item 53i) by `apps/mobile/tools/check-kotlin.ps1 ahead`:
// the real Ahead.kt with stand-in models, no phone and no Android. Not built into the app.
//
// The worst thing it could do to a person: at the second set or after Resume, the camera shows them and never counts
// again, or counts from where another set's person was, because two openings were given one model. So that comes first:
// every opening gets a model no other opening has had, whatever the order the openings and closings come in.

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

/** Stand-in models, numbered as made; the closed ones listed. */
private class Maker(var failing: Boolean = false) {
  var made = 0
  val closed = ArrayList<Int>()
  val ahead = Ahead<Int>({
    if (failing) throw IllegalStateException("no model")
    made += 1
    made
  }, { closed.add(it) })
}

fun main() {
  // The worst thing first: no model is ever given to two openings.
  val m = Maker()
  val first = m.ahead.take()
  m.ahead.closed()
  val second = m.ahead.take()
  check("the second set gets a model of its own, made while the first set's was let go", second != first && m.made == 2, "first $first, second $second")
  val third = m.ahead.take()
  check("two openings at once each get their own", third != second, "second $second, third $third")
  m.ahead.closed()
  check("one closed while another is in use: nothing made ahead yet", !m.ahead.ready && m.made == 3, "${m.made} made")
  m.ahead.closed()
  check("none in use: the next one is made ahead", m.ahead.ready && m.made == 4, "${m.made} made")
  val fourth = m.ahead.take()
  check("and the next opening takes it, made for it alone", fourth == 4 && !m.ahead.ready, "took $fourth")

  // Every order of openings and closings, from many threads at once: never one model to two openings.
  val race = Maker()
  val used = java.util.Collections.synchronizedList(ArrayList<Int>())
  val pool = Executors.newFixedThreadPool(8)
  val done = CountDownLatch(400)
  repeat(400) { opening ->
    pool.execute {
      val model = race.ahead.take()
      // Every third opening is closed before its model reads a picture, and hands it back unused.
      if (opening % 3 == 0) {
        race.ahead.unused(model)
      } else {
        used.add(model)
        race.ahead.closed()
      }
      done.countDown()
    }
  }
  done.await(30, TimeUnit.SECONDS)
  pool.shutdown()
  check("400 openings from 8 threads: no model that read a picture given to a second opening", used.size == 266 && used.size == used.toSet().size, "${used.size} used, ${used.toSet().size} different")

  // The rule's parts.
  val u = Maker()
  val unusedOne = u.ahead.take()
  u.ahead.unused(unusedOne)
  check("an opening closed before using its model: the model is kept for the next", u.ahead.ready && u.ahead.take() == unusedOne, "kept $unusedOne")
  val two = Maker()
  val a = two.ahead.take()
  val b = two.ahead.take()
  two.ahead.unused(a)
  two.ahead.unused(b)
  check("two openings closed before using theirs: the first kept, the second closed, never two kept", two.closed == listOf(b) && two.ahead.take() == a, "closed ${two.closed}")
  val f = Maker(failing = true)
  check("a model that cannot be made: the opening is told", runCatching { f.ahead.take() }.isFailure, "take() threw")
  f.ahead.closed()
  check("and nothing is made ahead, nothing is in use, nothing throws", !f.ahead.ready, "ready ${f.ahead.ready}")
  f.failing = false
  check("once it can be made again, the next opening has one", f.ahead.take() == 1, "${f.made} made")

  println(if (failed == 0) "All passed." else "$failed failed.")
  exitProcess(if (failed == 0) 0 else 1)
}

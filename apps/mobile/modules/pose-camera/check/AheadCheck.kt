package expo.modules.posecamera

// The model made ahead, checked on the laptop (ROADMAP Stage 5 item 53i) by `apps/mobile/tools/check-kotlin.ps1 ahead`:
// the real Ahead.kt with stand-in models, no phone and no Android. Not built into the app.
//
// The worst thing it could do to a person: at the second set or after Resume, the camera shows them and never counts
// again, or counts from where another set's person was, because two openings were given one model. So that comes first:
// every opening gets a model no other opening has had, whatever the order the openings and closings come in. Then: one
// model at most kept ready, let go when asked (the app hidden, the phone short of memory), and a model given back twice
// counted once.

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.system.exitProcess

private var failed = 0

private fun check(name: String, ok: Boolean, said: String) {
  println("${if (ok) "PASS" else "FAIL"}  $name  ($said)")
  if (!ok) failed += 1
}

/** A stand-in model: told apart by itself, as the real ones are, never by an equal number. */
private class Stand(val n: Int) {
  override fun toString() = "model $n"
}

/** Stand-in models, numbered as made; the closed ones listed. */
private class Maker(var failing: Boolean = false) {
  var made = 0
  val closed = ArrayList<Stand>()
  val ahead = Ahead<Stand>({
    if (failing) throw IllegalStateException("no model")
    made += 1
    Stand(made)
  }, { closed.add(it) })
}

fun main() {
  // The worst thing first: no model is ever given to two openings.
  val m = Maker()
  val first = m.ahead.take()
  m.ahead.closed(first, true)
  val second = m.ahead.take()
  check("the second set gets a model of its own, made while the first set's was let go", second !== first && m.made == 2, "first $first, second $second")
  val third = m.ahead.take()
  check("two openings at once each get their own", third !== second, "second $second, third $third")
  m.ahead.closed(second, true)
  check("one closed while another is in use: nothing made ahead yet", !m.ahead.ready && m.made == 3, "${m.made} made")
  m.ahead.closed(third, true)
  check("none in use: the next one is made ahead", m.ahead.ready && m.made == 4, "${m.made} made")
  val fourth = m.ahead.take()
  check("and the next opening takes it, made for it alone", fourth.n == 4 && !m.ahead.ready, "took $fourth")

  // Every order of openings and closings, from many threads at once: never one model to two openings.
  val race = Maker()
  val used = java.util.Collections.synchronizedList(ArrayList<Stand>())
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
        race.ahead.closed(model, true)
      }
      done.countDown()
    }
  }
  done.await(30, TimeUnit.SECONDS)
  pool.shutdown()
  val different = used.map { System.identityHashCode(it) to it.n }.toSet().size
  check("400 openings from 8 threads: no model that read a picture given to a second opening", used.size == 266 && different == 266, "${used.size} used, $different different")
  check("and none left counted in use", race.ahead.using == 0, "${race.ahead.using} in use")

  // Given back twice, counted once: a second close never lets a model be made ahead beside one still in use.
  val twice = Maker()
  val a = twice.ahead.take()
  val b = twice.ahead.take()
  twice.ahead.closed(a, true)
  twice.ahead.closed(a, true)
  check("one model closed twice while another is in use: nothing made ahead", !twice.ahead.ready && twice.ahead.using == 1 && twice.made == 2, "${twice.ahead.using} in use, ${twice.made} made")
  twice.ahead.unused(a)
  check("and handed back unused after it was closed: not kept", !twice.ahead.ready && twice.closed.isEmpty(), "ready ${twice.ahead.ready}")
  twice.ahead.closed(Stand(99), true)
  check("a model never taken, given back: nothing", twice.ahead.using == 1 && !twice.ahead.ready, "${twice.ahead.using} in use")
  twice.ahead.closed(b, true)
  check("the last one in use closed: one made ahead", twice.ahead.ready && twice.made == 3, "${twice.made} made")

  // A camera closed while the app is hidden makes no model ahead (the re-check's N1).
  val hidden = Maker()
  hidden.ahead.closed(hidden.ahead.take(), false)
  check("the last one in use closed while the app is hidden: none made ahead", !hidden.ahead.ready && hidden.made == 1 && hidden.ahead.using == 0, "${hidden.made} made")
  hidden.ahead.closed(hidden.ahead.take(), true)
  check("and on the screen again, the next one is made ahead", hidden.ahead.ready && hidden.made == 3, "${hidden.made} made")

  // Let go when asked: the app hidden, the phone short of memory.
  val drop = Maker()
  drop.ahead.closed(drop.ahead.take(), true)
  val kept = drop.made
  drop.ahead.drop()
  check("the one kept ready is closed on drop, and none is kept", !drop.ahead.ready && drop.closed.size == 1 && drop.closed[0].n == kept, "closed ${drop.closed}")
  drop.ahead.drop()
  check("drop with none kept: nothing", drop.closed.size == 1, "closed ${drop.closed}")
  val after = drop.ahead.take()
  check("the next opening after a drop makes its own", after.n == kept + 1, "took $after")
  val busy = Maker()
  val inUse = busy.ahead.take()
  busy.ahead.drop()
  check("drop never closes a model in use", busy.closed.isEmpty() && busy.ahead.using == 1, "closed ${busy.closed}, using $inUse")

  // The rule's parts.
  val u = Maker()
  val unusedOne = u.ahead.take()
  u.ahead.unused(unusedOne)
  check("an opening closed before using its model: the model is kept for the next", u.ahead.ready && u.ahead.take() === unusedOne, "kept $unusedOne")
  val two = Maker()
  val x = two.ahead.take()
  val y = two.ahead.take()
  two.ahead.unused(x)
  two.ahead.unused(y)
  check("two openings closed before using theirs: the first kept, the second closed, never two kept", two.closed == listOf(y) && two.ahead.take() === x, "closed ${two.closed}")
  val f = Maker(failing = true)
  check("a model that cannot be made: the opening is told", runCatching { f.ahead.take() }.isFailure, "take() threw")
  check("and nothing is in use, nothing kept", !f.ahead.ready && f.ahead.using == 0, "ready ${f.ahead.ready}, using ${f.ahead.using}")
  f.failing = false
  check("once it can be made again, the next opening has one", f.ahead.take().n == 1, "${f.made} made")
  val g = Maker()
  val gm = g.ahead.take()
  g.failing = true
  g.ahead.closed(gm, true)
  check("the next one cannot be made as the last closes: nothing kept, nothing thrown", !g.ahead.ready && g.ahead.using == 0, "ready ${g.ahead.ready}")

  println(if (failed == 0) "All passed." else "$failed failed.")
  exitProcess(if (failed == 0) 0 else 1)
}

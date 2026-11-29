package expo.modules.runmotion

// The step counter's readings waiting for the app to take them (ROADMAP Stage 5 item 37v, the second running hunt's B4).
// Each reading is the counter's total and when it came, and the app turns them into the run's steps at their own times
// (src/screens/running/indoorSteps.ts): a gap of ten seconds or more between two readings is a stand. Full, the queue
// never drops its oldest reading, which left a gap of minutes before the first one kept and the app read it as a stand
// with every step in it squeezed into one moment. It drops the one reading whose going leaves the shortest gap between the
// readings either side of it instead: the totals count every step, so the reading after it carries that reading's steps a
// moment later; the readings either side of a stand are the last ever chosen, so every stand keeps its length. The first
// and the last reading waiting are never dropped (the first may be the run's first count, where its steps begin). Past
// about two and a half hours unlooked (900 readings ten seconds apart), the readings left are more than ten seconds
// apart, and the app reads each gap as a short stand. Any change to this file runs its check before it is pushed. Plain
// Kotlin with no Android in it, so `apps/mobile/tools/check-step-queue.ps1` runs it on the laptop.
internal class StepQueue(private val most: Int) {
  private val ats = ArrayList<Double>()
  private val totals = ArrayList<Double>()

  val size: Int
    get() = ats.size

  init {
    require(most >= 2) { "A step queue holds at least two readings." }
  }

  fun add(at: Double, steps: Double) {
    ats.add(at)
    totals.add(steps)
    while (ats.size > most) joinClosest()
  }

  fun take(): List<Map<String, Any>> {
    val out = ats.indices.map { mapOf<String, Any>("at" to ats[it], "steps" to totals[it]) }
    clear()
    return out
  }

  fun clear() {
    ats.clear()
    totals.clear()
  }

  /** The reading whose neighbours sit closest together is dropped (the oldest of equals), never the first or the last. */
  private fun joinClosest() {
    var drop = 1
    var closest = Double.POSITIVE_INFINITY
    for (i in 1 until ats.size - 1) {
      val gap = ats[i + 1] - ats[i - 1]
      if (gap < closest) {
        closest = gap
        drop = i
      }
    }
    ats.removeAt(drop)
    totals.removeAt(drop)
  }
}

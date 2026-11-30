package expo.modules.posecamera

// Which camera pictures are handed to the pose model (ROADMAP Stage 5 item 53f, the engine hunt's B3). Kotlin with no
// Android in it, so `apps/mobile/tools/check-kotlin.ps1 handover` runs it on the laptop.
//
// The library's live mode keeps one picture being read and one waiting, and a newer picture throws the waiting one away
// with no answer (tasks-core 1.0.0's TaskInfo: a FlowLimiterCalculator with max_in_flight 1 and max_in_queue 1). The
// camera screen copies and turns every picture before handing it over, so a picture handed over while two are already out
// is copied for nothing. This holds a picture back while `most` are out. An answer says that picture, and every earlier
// one, is no longer out (an earlier one with no answer was thrown away). One out longer than `lostMs` with no answer is
// taken as lost, so an answer that never comes can never stop the camera for good.

internal class Handover(private val most: Int, private val lostMs: Long) {
  private val out = ArrayDeque<Long>()

  init {
    require(most >= 1) { "At least one picture is handed over." }
    require(lostMs > 0) { "A picture is lost after a wait, never at once." }
  }

  /** Whether a picture may be handed over at `now`, in milliseconds on the clock the pictures' times are on. */
  @Synchronized
  fun mayHand(now: Long): Boolean {
    while (out.isNotEmpty() && now - out.first() > lostMs) out.removeFirst()
    return out.size < most
  }

  /** The picture with this time is handed over. Called before the model is given it, since its answer may come first. */
  @Synchronized
  fun handed(time: Long) {
    out.addLast(time)
  }

  /** The answer to the picture with this time: it and every earlier picture are no longer out. */
  @Synchronized
  fun answered(time: Long) {
    while (out.isNotEmpty() && out.first() <= time) out.removeFirst()
  }

  /** How many pictures are out. */
  val outNow: Int
    @Synchronized get() = out.size
}

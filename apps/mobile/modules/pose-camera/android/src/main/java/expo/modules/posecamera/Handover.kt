package expo.modules.posecamera

// Which camera pictures are handed to the pose model (ROADMAP Stage 5 items 53f and 53i). Kotlin with no Android in it, so
// `apps/mobile/tools/check-kotlin.ps1 handover` runs it on the laptop.
//
// The library's live mode keeps one picture being read and one waiting, and a newer picture throws the waiting one away
// with no answer (tasks-core 1.0.0's TaskInfo: a FlowLimiterCalculator with max_in_flight 1 and max_in_queue 1). The
// camera screen copies and turns every picture before handing it over, so a picture handed over while two are already out
// is copied for nothing (53f). This holds a picture back while `most` are out. An answer says that picture, and every
// earlier one, is no longer out (an earlier one with no answer was thrown away). One out longer than `lostMs` with no
// answer is taken as lost, so an answer that never comes can never stop the camera for good.
//
// And a picture is not handed over to wait while the camera will give a newer one before the model is free (53i). The
// screen shows the picture the model has just read, so a picture that waits makes the body on the screen that much
// later. On a cool phone the model reads faster than the camera films and none waits; on a hot one (Kd's, its chip held
// at a third of its speed) the waiting picture waited most of a reading, and the body on the screen was 265 ms behind
// the person, where a picture handed over only once the model was free was 180 ms behind but a sixth fewer were read.
// Held back only when even the quickest of the last readings would still be going when the next picture comes (by the
// longest of the camera's last gaps), the newer picture is read in its place and the model is never left waiting: as many
// answers as before, each from a newer picture. Readings and gaps are learnt from the last few of each, so nothing here is
// set for one phone.

internal class Handover(private val most: Int, private val lostMs: Long) {
  private val out = ArrayDeque<Long>()
  /** The model's last readings, in milliseconds, and the camera's last times between two pictures. */
  private val reads = Recent(KEPT)
  private val gaps = Recent(KEPT)
  /** When the model began reading the first picture out; when the last answer came; when the last picture came. */
  private var readingSince = 0L
  private var lastAnswer = Long.MIN_VALUE
  private var lastPicture = Long.MIN_VALUE

  init {
    require(most >= 1) { "At least one picture is handed over." }
    require(lostMs > 0) { "A picture is lost after a wait, never at once." }
  }

  /** Whether the camera's picture that came at `now` may be handed over, in milliseconds on the clock the pictures'
   *  times are on. Asked once for every picture the camera gives. */
  @Synchronized
  fun mayHand(now: Long): Boolean {
    if (lastPicture != Long.MIN_VALUE && now > lastPicture) gaps.add(now - lastPicture)
    lastPicture = now
    var lost = false
    while (out.isNotEmpty() && now - out.first() > lostMs) {
      out.removeFirst()
      lost = true
    }
    // What is left after a lost one may already be being read: from now, as far as is known.
    if (lost) readingSince = now
    if (out.isEmpty()) return true
    if (out.size >= most) return false
    // One being read: this picture would wait until it is answered. Held back only if a newer one is sure to come first.
    // Until both are known, as before 53i.
    val read = reads.least() ?: return true
    val gap = gaps.most() ?: return true
    return readingSince + read - now < gap
  }

  /** The picture with this time is handed over. Called before the model is given it, since its answer may come first. */
  @Synchronized
  fun handed(time: Long) {
    if (out.isEmpty()) readingSince = maxOf(time, lastAnswer)
    out.addLast(time)
  }

  /** The answer to the picture with this time, come at `at`: it and every earlier picture are no longer out, and the
   *  model starts on the next one out at once. */
  @Synchronized
  fun answered(time: Long, at: Long) {
    if (out.isNotEmpty() && out.first() <= time) {
      while (out.isNotEmpty() && out.first() <= time) out.removeFirst()
      // The picture answered was being read from when the model was free and the picture had come.
      if (at >= readingSince) reads.add(at - readingSince)
    }
    lastAnswer = at
    readingSince = at
  }

  /** How many pictures are out. */
  val outNow: Int
    @Synchronized get() = out.size

  private companion object {
    /** How many of the last readings and camera gaps are kept: a few, so a phone warming or cooling is followed within a
     *  second. */
    const val KEPT = 5
  }
}

/** The last `size` numbers: their least and their most. */
internal class Recent(private val size: Int) {
  private val kept = LongArray(size)
  private var count = 0
  private var next = 0

  init {
    require(size >= 1) { "At least one is kept." }
  }

  fun add(value: Long) {
    kept[next] = value
    next = (next + 1) % size
    if (count < size) count += 1
  }

  fun least(): Long? = if (count == 0) null else kept.copyOf(count).min()

  fun most(): Long? = if (count == 0) null else kept.copyOf(count).max()
}

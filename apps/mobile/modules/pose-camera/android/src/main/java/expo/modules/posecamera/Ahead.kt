package expo.modules.posecamera

import java.util.Collections
import java.util.IdentityHashMap

// The pose model made ahead for the next camera opening (ROADMAP Stage 5 item 53i). Kotlin with no Android in it, so
// `apps/mobile/tools/check-kotlin.ps1 ahead` runs it on the laptop.
//
// Each opening of the camera (a set, a Resume) read the whole model file and built the model before the camera started,
// and the screen stayed black meanwhile: 0.65 to 0.9 s on Kd's cool phone, 1.6 to 1.7 s on his hot one, 1.5 s the first
// time (53i). Now, once nobody is using one, the next model is made at once, while the person rests, and the next opening
// takes it ready. Each opening still has a model of its own that no other opening has used, as every proof video was read
// by a model of its own: the model follows a person from one picture to the next, so one kept from another set could start
// from where that set's person was. One model at most is kept ready, beside those in use: made when the last one in use is
// closed while the app is on the screen, or kept when an opening hands its model back unread. It is kept until an opening
// takes it, or until `drop` (the app hidden, or the phone short of memory); none is made for a camera closed while the app
// is hidden (the re-check's N1).

internal class Ahead<M : Any>(private val make: () -> M, private val close: (M) -> Unit) {
  private var spare: M? = null
  /** The models openings have taken and not yet given back, by the model itself: a model given back twice counts once. */
  private val inUse: MutableSet<M> = Collections.newSetFromMap(IdentityHashMap())

  /** A model for an opening of the camera: the one made ahead if there is one, else one made now (on the caller's thread,
   *  never the screen's). It may throw, as `make` does; nothing is then in use. */
  @Synchronized
  fun take(): M {
    val ready = spare
    spare = null
    val model = ready ?: make()
    inUse.add(model)
    return model
  }

  /** An opening that took this model let go of it before it read a picture: kept as the next one, if none is kept
   *  already. One not taken, or given back already, is nothing here. */
  @Synchronized
  fun unused(model: M) {
    if (!inUse.remove(model)) return
    if (spare == null) spare = model else close(model)
  }

  /** An opening has closed the model it took: once none is in use, the next one is made now, unless one is kept already
   *  or the app is not on the screen (`shown` false). One not taken, or given back already, is nothing here. A failure to
   *  make it is nothing either: the next opening makes its own and says so. */
  @Synchronized
  fun closed(model: M, shown: Boolean) {
    if (!inUse.remove(model)) return
    if (!shown || inUse.isNotEmpty() || spare != null) return
    spare = try {
      make()
    } catch (e: Throwable) {
      null
    }
  }

  /** The model kept ready, if any, is closed: the next opening makes its own, as before 53i. */
  @Synchronized
  fun drop() {
    val kept = spare ?: return
    spare = null
    close(kept)
  }

  /** Whether one is kept ready, and how many are in use (for the check). */
  val ready: Boolean
    @Synchronized get() = spare != null
  val using: Int
    @Synchronized get() = inUse.size
}

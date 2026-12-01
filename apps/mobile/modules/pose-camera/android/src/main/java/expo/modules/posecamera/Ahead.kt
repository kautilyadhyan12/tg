package expo.modules.posecamera

// The pose model made ahead for the next camera opening (ROADMAP Stage 5 item 53i). Kotlin with no Android in it, so
// `apps/mobile/tools/check-kotlin.ps1 ahead` runs it on the laptop.
//
// Each opening of the camera (a set, a Resume) read the whole model file and built the model before the camera started,
// and the screen stayed black meanwhile: 0.65 to 0.9 s on Kd's cool phone, 1.6 to 1.7 s on his hot one, 1.5 s the first
// time (53i). Now, once nobody is using one, the next model is made at once, while the person rests, and the next opening
// takes it ready. Each opening still has a model of its own that no other opening has used, as every proof video was read
// by a model of its own: the model follows a person from one picture to the next, so one kept from another set could start
// from where that set's person was. Only one is made ahead, and only while none is in use, so at most one model is kept
// beside the one being used, and only for the moment an opening takes the one made ahead.

internal class Ahead<M : Any>(private val make: () -> M, private val close: (M) -> Unit) {
  private var spare: M? = null
  private var inUse = 0

  /** A model for an opening of the camera: the one made ahead if there is one, else one made now (on the caller's thread,
   *  never the screen's). It may throw, as `make` does; nothing is then in use. */
  @Synchronized
  fun take(): M {
    val ready = spare
    spare = null
    val model = ready ?: make()
    inUse += 1
    return model
  }

  /** An opening that took a model let go of it before using it: kept as the next one, if none is kept already. */
  @Synchronized
  fun unused(model: M) {
    inUse = maxOf(0, inUse - 1)
    if (spare == null) spare = model else close(model)
  }

  /** An opening has closed the model it took: once none is in use, the next one is made now, unless one is kept already. A
   *  failure to make it is nothing here: the next opening makes its own and says so. */
  @Synchronized
  fun closed() {
    inUse = maxOf(0, inUse - 1)
    if (inUse > 0 || spare != null) return
    spare = try {
      make()
    } catch (e: Throwable) {
      null
    }
  }

  /** Whether one is kept ready (for the check). */
  val ready: Boolean
    @Synchronized get() = spare != null
}

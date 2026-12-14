import Foundation

// The pose model made ahead for the next camera opening (ROADMAP Stage 5 41g): Android's Ahead.kt (53i) on an iPhone, rule
// for rule. Swift with nothing of the iPhone in it, so the Mac checks it by itself with Android's own cases
// (check/ios/main.swift, in the iPhone check).
//
// Each opening of the camera (a set, a Resume) would build the model before the camera started, the screen black meanwhile.
// So once nobody is using one, the next model is made at once, while the person rests, and the next opening takes it ready.
// Each opening still has a model of its own that no other opening has used, as every proof video was read by a model of its
// own: the model follows a person from one picture to the next, so one kept from another set could start from where that
// set's person was. One model at most is kept ready, beside those in use: made when the last one in use is closed while the
// app is on the screen, or kept when an opening hands its model back unread. It is kept until an opening takes it, or until
// `drop` (the app gone to the background, or the iPhone short of memory); none is made for a camera closed while the app is
// in the background.

final class Ahead<M: AnyObject> {
  private let make: () throws -> M
  private let close: (M) -> Void
  private var spare: M?
  /// The models openings have taken and not yet given back, by the model itself: a model given back twice counts once.
  private var inUse: [M] = []
  private let lock = NSLock()

  init(make: @escaping () throws -> M, close: @escaping (M) -> Void) {
    self.make = make
    self.close = close
  }

  /// A model for an opening of the camera: the one made ahead if there is one, else one made now (on the caller's queue,
  /// never the screen's). It may throw, as `make` does; nothing is then in use.
  func take() throws -> M {
    lock.lock()
    defer { lock.unlock() }
    let ready = spare
    spare = nil
    let model = try ready ?? make()
    inUse.append(model)
    return model
  }

  /// An opening that took this model let go of it before it read a picture: kept as the next one, if none is kept already.
  /// One not taken, or given back already, is nothing here.
  func unused(_ model: M) {
    lock.lock()
    defer { lock.unlock() }
    guard given(back: model) else { return }
    if spare == nil { spare = model } else { close(model) }
  }

  /// An opening has closed the model it took: once none is in use, the next one is made now, unless one is kept already or
  /// the app is in the background (`shown` false). One not taken, or given back already, is nothing here. A failure to make
  /// it is nothing either: the next opening makes its own and says so.
  func closed(_ model: M, shown: Bool) {
    lock.lock()
    defer { lock.unlock() }
    guard given(back: model) else { return }
    if !shown || !inUse.isEmpty || spare != nil { return }
    spare = try? make()
  }

  /// The model kept ready, if any, is let go: the next opening makes its own.
  func drop() {
    lock.lock()
    defer { lock.unlock() }
    guard let kept = spare else { return }
    spare = nil
    close(kept)
  }

  /// Whether one is kept ready, and how many are in use (for the check).
  var ready: Bool {
    lock.lock()
    defer { lock.unlock() }
    return spare != nil
  }

  var using: Int {
    lock.lock()
    defer { lock.unlock() }
    return inUse.count
  }

  /// Takes this very model out of those in use: false when it was not in use.
  private func given(back model: M) -> Bool {
    guard let at = inUse.firstIndex(where: { $0 === model }) else { return false }
    inUse.remove(at: at)
    return true
  }
}

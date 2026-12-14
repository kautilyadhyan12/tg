import Foundation

// Which camera pictures are handed to the pose model (ROADMAP Stage 5 41g): Android's Handover.kt (53f and 53i) on an iPhone,
// rule for rule. Swift with nothing of the iPhone in it, so the Mac checks it by itself with Android's own cases
// (check/ios/main.swift, in the iPhone check).
//
// The library's live mode keeps one picture being read and one waiting, and a newer picture throws the waiting one away with
// no answer. The camera screen copies every picture before handing it over, so a picture handed over while two are already
// out is copied for nothing (53f). This holds a picture back while `most` are out. An answer says that picture, and every
// earlier one, is no longer out (an earlier one with no answer was thrown away). One out longer than `lostMs` with no answer
// is taken as lost, so an answer that never comes can never stop the camera for good.
//
// And a picture is not handed over to wait while the camera will give a newer one before the model is free (53i): the screen
// shows the picture the model has just read, so a picture that waits makes the body on the screen that much later. Held back
// only when even the quickest of the last readings would still be going when the next picture comes (by the longest of the
// camera's last gaps). Readings and gaps are learnt from the last few of each, so nothing here is set for one phone.

final class Handover {
  /// How many of the last readings and camera gaps are kept: a few, so a phone warming or cooling is followed within a
  /// second.
  static let kept = 5

  private let most: Int
  private let lostMs: Int64
  private var out: [Int64] = []
  /// The model's last readings, in milliseconds, and the camera's last times between two pictures.
  private let reads = Recent(Handover.kept)
  private let gaps = Recent(Handover.kept)
  /// When the model began reading the first picture out; when the last answer came; when the last picture came.
  private var readingSince: Int64 = 0
  private var lastAnswer = Int64.min
  private var lastPicture = Int64.min
  private let lock = NSLock()

  /// None when no picture could ever be handed over (`most` under one) or one would be lost at once (`lostMs` of none).
  init?(most: Int, lostMs: Int64) {
    guard most >= 1, lostMs > 0 else { return nil }
    self.most = most
    self.lostMs = lostMs
  }

  /// Whether the camera's picture that came at `now` may be handed over, in milliseconds on the clock the pictures' times
  /// are on. Asked once for every picture the camera gives.
  func mayHand(_ now: Int64) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if lastPicture != Int64.min && now > lastPicture { gaps.add(now - lastPicture) }
    lastPicture = now
    var lost = false
    while let first = out.first, now - first > lostMs {
      out.removeFirst()
      lost = true
    }
    // What is left after a lost one may already be being read: from now, as far as is known.
    if lost { readingSince = now }
    if out.isEmpty { return true }
    if out.count >= most { return false }
    // One being read: this picture would wait until it is answered. Held back only if a newer one is sure to come first.
    // Until both are known, as before 53i.
    guard let read = reads.least(), let gap = gaps.most() else { return true }
    return readingSince + read - now < gap
  }

  /// The picture with this time is handed over. Called before the model is given it, since its answer may come first.
  func handed(_ time: Int64) {
    lock.lock()
    defer { lock.unlock() }
    if out.isEmpty { readingSince = max(time, lastAnswer) }
    out.append(time)
  }

  /// The answer to the picture with this time, come at `at`: it and every earlier picture are no longer out, and the model
  /// starts on the next one out at once.
  func answered(_ time: Int64, at: Int64) {
    lock.lock()
    defer { lock.unlock() }
    if let first = out.first, first <= time {
      while let next = out.first, next <= time { out.removeFirst() }
      // The picture answered was being read from when the model was free and the picture had come.
      if at >= readingSince { reads.add(at - readingSince) }
    }
    lastAnswer = at
    readingSince = at
  }

  /// How many pictures are out.
  var outNow: Int {
    lock.lock()
    defer { lock.unlock() }
    return out.count
  }
}

/// The last `size` numbers: their least and their most.
final class Recent {
  private var kept: [Int64]
  private var count = 0
  private var next = 0

  /// At least one is kept.
  init(_ size: Int) {
    kept = Array(repeating: 0, count: max(1, size))
  }

  func add(_ value: Int64) {
    kept[next] = value
    next = (next + 1) % kept.count
    if count < kept.count { count += 1 }
  }

  func least() -> Int64? { count == 0 ? nil : kept[0..<count].min() }

  func most() -> Int64? { count == 0 ? nil : kept[0..<count].max() }
}

import Foundation

// What the iPhone hands the camera screen's own code, made Android's (ROADMAP Stage 5 41g). The app's code
// (src/camera/poseFrame.ts) reads each answer as Android's module sends it, so the counting and the form check are one code
// on both phones: gravity in m/s² pointing up as the phone feels Earth hold it, the phone's turning in radians about its own
// three axes, and how the screen is turned from those axes in Android's degrees. Swift with nothing of the iPhone in it, so
// the Mac checks it by itself (check/ios/main.swift, in the iPhone check).

enum PhoneAxes {
  /// One g, as Apple reports gravity, in m/s².
  static let metresPerG = 9.80665

  /// Android's gravity reading from Apple's. Both are read in the phone's own axes, x to the right across the screen, y up
  /// it, z out of it; but Apple's points the way Earth pulls, in g (an upright iPhone reads about [0, -1, 0]), and Android's
  /// the way the phone is held against it, in m/s² (an upright phone reads about [0, 9.81, 0]). So it is turned over and
  /// scaled.
  static func androidGravity(x: Double, y: Double, z: Double) -> [Double] {
    [0 - x * metresPerG, 0 - y * metresPerG, 0 - z * metresPerG]
  }

  /// How the screen is turned from the phone's own axes, as Android's screen rotation says it, in degrees: 0 upright, 90 with
  /// the phone turned a quarter turn left (its top to the left, Apple's "landscape right"), 180 upside down, 270 turned a
  /// quarter turn right (Apple's "landscape left"). Read from the screen's way up, the very reading the camera turns its
  /// pictures upright by, so the two never disagree.
  static func turn(of way: ScreenWay) -> Int {
    switch way {
    case .upright: return 0
    case .topLeft: return 90
    case .upsideDown: return 180
    case .topRight: return 270
    }
  }

  /// The camera's steady speed, in pictures a second: Android's pick (53a), of the speeds the camera can hold, the fastest no
  /// faster than 24 and no slower than 15, held there in a dim room too (a speed that falls below 15 leaves the model too
  /// few pictures). Each range is one the camera offers, slowest and fastest. None when it offers no such speed: the camera
  /// keeps its own.
  static func frames(offered: [(least: Double, most: Double)]) -> Int? {
    var best: Int?
    for range in offered where range.most.isFinite && range.least.isFinite {
      let fastest = Int(min(Double(framesMost), range.most).rounded(.down))
      guard fastest >= framesLeast, Double(fastest) >= range.least else { continue }
      if best.map({ fastest > $0 }) ?? true { best = fastest }
    }
    return best
  }

  static let framesMost = 24
  static let framesLeast = 15
}

/// Which way up the screen is shown, as the iPhone turns it.
enum ScreenWay {
  case upright
  /// Turned a quarter turn left: the phone's top to the left.
  case topLeft
  case upsideDown
  /// Turned a quarter turn right: the phone's top to the right.
  case topRight
}

/// How far the phone turned since the answer before (53c), from its gyroscope: radians about its own three axes, as Android
/// reads its own, the turns added up between two answers. A gap between two readings longer than `gapSeconds` leaves the
/// turning in it unknown, and so does one gone quiet. Times are seconds: `at` on the motion's own clock, `now` and `seenAt`
/// on the clock the answers are judged by.
final class Spin {
  /// Apple gives a reading about every 20 ms at the rate asked for here; Android's gap, 200 ms.
  static let gapSeconds = 0.2

  private var turned = [0.0, 0.0, 0.0]
  private var at = 0.0
  private var seenAt = 0.0
  private var gap = true
  private let lock = NSLock()

  /// One reading of the turning speed, radians a second about each axis, taken at `at` and come at `seenAt`.
  func reading(x: Double, y: Double, z: Double, at: Double, seenAt: Double) {
    lock.lock()
    defer { lock.unlock() }
    let dt = at - self.at
    if self.at == 0 || dt <= 0 || dt > Spin.gapSeconds {
      gap = true
    } else {
      turned[0] += x * dt
      turned[1] += y * dt
      turned[2] += z * dt
    }
    self.at = at
    self.seenAt = seenAt
  }

  /// How far the phone turned since the last answer, and from now on the next; none when that is not known (no gyroscope,
  /// one gone quiet, or a gap in its readings).
  func since(now: Double) -> [Double]? {
    lock.lock()
    defer { lock.unlock() }
    let known = !gap && seenAt != 0 && now - seenAt <= Spin.gapSeconds
    let out = known ? turned : nil
    turned = [0.0, 0.0, 0.0]
    gap = false
    return out
  }
}

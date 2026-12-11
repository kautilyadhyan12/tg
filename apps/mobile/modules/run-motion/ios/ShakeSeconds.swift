import Foundation

/// One second of a run's shake, handed to the app: when it ended (ms since 1970), its number in m/s², how many readings.
struct ShakeSecond: Equatable {
  let at: Double
  let sd: Double
  let n: Int
}

/// How much the phone is shaken in each second of a run (ROADMAP Stage 5 41c; Android's is 37i's `Motion` in
/// android/.../RunMotionModule.kt, which this follows step for step): the standard deviation over the second of the
/// acceleration's size, gravity included, so how the phone is held does not matter. Nothing here decides what is still or
/// moving: the app's own code does (src/screens/running/autoPause.ts), from limits measured in m/s².
///
/// An iPhone hands its acceleration over in g (Apple's CMAcceleration: "in G's"), Android in m/s²: each size is turned into
/// m/s² before anything is summed. Read as it comes, a runner's shake would be 9.8 times smaller and Auto-pause would take
/// every second of a walk for a stop (41c's worst thing; check/ios/main.swift holds it on real iPhone recordings).
/// Plain Swift with no iPhone in it, so the Mac checks it with no simulator.
struct ShakeSeconds {
  /// The size of a g in m/s² (the standard gravity, as 37i's tool reads iPhone recordings).
  static let metresPerG = 9.80665
  /// A second with fewer readings than this was not reported: not known, never still.
  static let leastReadings = 10
  /// At most this many seconds wait to be taken (15 minutes), then the oldest go.
  static let mostWaiting = 900

  private var waiting: [ShakeSecond] = []
  /// The second being summed (ms since 1970 / 1000, rounded down), and its sums, taken from its first size so the sum of
  /// the squares loses nothing to the size of gravity.
  private var second = Int64.min
  private var count = 0
  private var first = 0.0
  private var sum = 0.0
  private var sumSquares = 0.0

  /// One reading: when it was taken (ms since 1970) and the acceleration along the phone's three axes, in g.
  mutating func add(atMs: Double, x: Double, y: Double, z: Double) {
    guard atMs.isFinite else { return }
    let size = (x * x + y * y + z * z).squareRoot() * ShakeSeconds.metresPerG
    guard size.isFinite else { return }
    let its = Int64((atMs / 1000).rounded(.down))
    if its > second {
      close()
      second = its
    }
    if count == 0 { first = size }
    let d = size - first
    count += 1
    sum += d
    sumSquares += d * d
  }

  /// The seconds finished since the last take, oldest first.
  mutating func take() -> [ShakeSecond] {
    let out = waiting
    waiting.removeAll()
    return out
  }

  mutating func clear() {
    waiting.removeAll()
    second = Int64.min
    count = 0
    sum = 0
    sumSquares = 0
  }

  /// The second summed so far is finished: kept if the phone reported it.
  private mutating func close() {
    if second != Int64.min && count >= ShakeSeconds.leastReadings {
      let mean = sum / Double(count)
      let sd = max(0, sumSquares / Double(count) - mean * mean).squareRoot()
      waiting.append(ShakeSecond(at: Double(second + 1) * 1000, sd: sd, n: count))
      if waiting.count > ShakeSeconds.mostWaiting { waiting.removeFirst(waiting.count - ShakeSeconds.mostWaiting) }
    }
    count = 0
    sum = 0
    sumSquares = 0
  }
}

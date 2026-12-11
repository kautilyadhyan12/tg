import Foundation

/// One reading of the step count: when it came (ms since 1970) and the count's total.
struct StepReading: Equatable {
  let at: Double
  let steps: Double
}

/// The step count's readings waiting for the app to take them (ROADMAP Stage 5 41c): Android's StepQueue.kt (37v) in
/// Swift, rule for rule, and checked by the same cases (check/ios/main.swift, as check/StepQueueCheck.kt). The app reads a
/// gap of ten seconds or more between two readings as a stand (src/screens/running/indoorSteps.ts). Full, the queue drops
/// the one reading whose going leaves the shortest gap between the readings either side of it, never the first or the last:
/// the totals count every step, so the reading after it carries its steps a moment later, and every stand keeps its length.
struct StepQueue {
  private let most: Int
  private var readings: [StepReading] = []

  init(most: Int) {
    precondition(most >= 2, "A step queue holds at least two readings.")
    self.most = most
  }

  var count: Int { readings.count }

  mutating func add(at: Double, steps: Double) {
    readings.append(StepReading(at: at, steps: steps))
    while readings.count > most { joinClosest() }
  }

  mutating func take() -> [StepReading] {
    let out = readings
    readings.removeAll()
    return out
  }

  mutating func clear() {
    readings.removeAll()
  }

  /// The reading whose neighbours sit closest together is dropped (the oldest of equals), never the first or the last.
  private mutating func joinClosest() {
    var drop = 1
    var closest = Double.infinity
    for i in 1..<(readings.count - 1) {
      let gap = readings[i + 1].at - readings[i - 1].at
      if gap < closest {
        closest = gap
        drop = i
      }
    }
    readings.remove(at: drop)
  }
}

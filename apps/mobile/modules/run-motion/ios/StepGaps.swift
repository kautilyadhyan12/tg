import Foundation

/// The steps an iPhone counted while the app slept (ROADMAP Stage 5 41d). An indoor run asks for no location, so with the
/// screen locked an iPhone stops the app, or closes it: no step answer is asked for until it is opened again, and the first
/// answer then holds every step taken meanwhile. Handed over as one reading at that moment, the app reads the minutes before
/// it as a stand (src/screens/running/recorder.ts, `standBefore`), and Auto-pause takes the locked minutes, and their steps,
/// off the run. But an iPhone keeps its step count for seven days and answers for any moment of them (StepStart): so an
/// answer that comes more than `asleepAfterMs` after the one before it is a sleep, and the iPhone is asked for its total at
/// each `everyMs` across it (`StepSleep.marks`); a reading is kept at each mark where the total rose, so a stand inside the
/// sleep is the stand it was and every step is the run's at the time it was taken (Kd, 2026-12-11: "just the result when
/// they unlock ned to be correct and updated thatis all"). Where the iPhone does not answer for a mark, or answers more
/// coarsely than the marks (a rise no person steps), the steps are spread evenly across the sleep instead: every one is the
/// run's, and no stand is made up inside it. Plain Swift with no iPhone in it, so the Mac checks it (check/ios/main.swift).
struct StepGaps {
  /// Answers are asked for each second; one this much after the last came after a sleep.
  static let asleepAfterMs = 3_000.0
  /// Well under the ten seconds the app reads as a stand (indoorSteps.ts, STEP_PAUSE_MS).
  static let everyMs = 5_000.0
  /// The readings one sleep may become: a day asleep, the longest run (RUN_MAX_ELAPSED_MS), is still a reading every
  /// 9.6 seconds, under the ten of a stand; and they fit the module's queue (Steps.mostWaiting) and the app's own limit
  /// of 10,000 a take (phoneStepsSchema).
  static let mostReadings = 9_000
  /// Faster than anybody steps (360 a minute; a sprinter's cadence is under 300): a rise this fast between two marks is
  /// the iPhone answering more coarsely than the marks, not a person.
  static let mostStepsPerSecond = 6.0

  /// The answer before: when it was asked for (ms since 1970), and the highest total so far.
  private var last: StepReading?

  /// A new listener (Start, or stop): nothing before it. The app opened again during a run (the iPhone closed it while
  /// locked): the last reading kept before it closed, so the first answer now fills the time it was away (round one, H1).
  mutating func restart(from kept: StepReading? = nil) {
    if let kept, kept.at.isFinite, kept.steps.isFinite {
      last = kept
    } else {
      last = nil
    }
  }

  /// What an answer is: one reading as it came, or, after a sleep in which the total rose, the sleep to fill.
  mutating func answer(at: Double, total: Double) -> StepAnswer {
    guard at.isFinite, total.isFinite else { return .readings([]) }
    let reading = StepReading(at: at, steps: total)
    guard let before = last else {
      last = reading
      return .readings([reading])
    }
    // An answer older than the last one is the app's to let go (StepTotals); it changes nothing here.
    guard at > before.at else { return .readings([reading]) }
    last = StepReading(at: at, steps: max(total, before.steps))
    let gap = at - before.at
    guard gap > StepGaps.asleepAfterMs, total > before.steps else { return .readings([reading]) }
    let parts = min(StepGaps.mostReadings, Int((gap / StepGaps.everyMs).rounded(.up)))
    let marks: [Double] = (1..<max(1, parts)).map { (k: Int) -> Double in before.at + gap * Double(k) / Double(parts) }
    return .slept(StepSleep(from: before, to: reading, marks: marks))
  }

  /// A sleep's readings from the iPhone's totals at its marks (nil where it gave none): one at each mark where the total
  /// rose, then the answer that ended the sleep. Evenly spread where a mark has no total or a rise no person steps.
  static func filled(_ sleep: StepSleep, totals: [Double?]) -> [StepReading] {
    let known: [Double] = totals.compactMap { $0 }.filter(\.isFinite)
    guard totals.count == sleep.marks.count, known.count == totals.count else { return spread(sleep) }
    var out: [StepReading] = []
    var made = sleep.from.steps
    var before = sleep.from
    for (mark, answered) in zip(sleep.marks, known) {
      let here = StepReading(at: mark, steps: min(sleep.to.steps, max(before.steps, answered)))
      guard isStepped(from: before, to: here) else { return spread(sleep) }
      if here.steps > made {
        out.append(here)
        made = here.steps
      }
      before = here
    }
    guard isStepped(from: before, to: sleep.to) else { return spread(sleep) }
    if sleep.to.steps > made { out.append(sleep.to) }
    return out
  }

  /// The sleep's steps spread evenly across it, a reading at each mark, whole totals rising, the last the answer's own.
  static func spread(_ sleep: StepSleep) -> [StepReading] {
    let parts = sleep.marks.count + 1
    let gained = sleep.to.steps - sleep.from.steps
    var out: [StepReading] = []
    var made = sleep.from.steps
    for k in 1...parts {
      // Multiplied first, then divided, as the fixture's maker does (tools/locked-runs-fixture.mjs): the same whole number.
      let steps = k == parts ? sleep.to.steps : sleep.from.steps + (gained * Double(k) / Double(parts)).rounded(.down)
      guard steps > made else { continue }
      out.append(StepReading(at: k == parts ? sleep.to.at : sleep.marks[k - 1], steps: steps))
      made = steps
    }
    return out
  }

  /// Whether the rise between two readings is one a person steps.
  private static func isStepped(from: StepReading, to: StepReading) -> Bool {
    let seconds = (to.at - from.at) / 1000
    guard seconds > 0 else { return to.steps <= from.steps }
    return (to.steps - from.steps) / seconds <= mostStepsPerSecond
  }
}

/// A time the app slept through: the answer before it, the answer that ended it, and the moments between to ask the
/// iPhone for its total at (ms since 1970).
struct StepSleep: Equatable {
  let from: StepReading
  let to: StepReading
  let marks: [Double]
}

enum StepAnswer: Equatable {
  /// As it came: no sleep before it, or one in which no step was taken (a stand the app sees as one).
  case readings([StepReading])
  /// A sleep in which steps were taken: its marks to be asked for (`StepGaps.filled`).
  case slept(StepSleep)
}

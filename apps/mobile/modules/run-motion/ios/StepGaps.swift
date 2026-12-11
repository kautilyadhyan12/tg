import Foundation

/// The steps an iPhone counted while the app slept (ROADMAP Stage 5 41d). An indoor run asks for no location, so with the
/// screen locked an iPhone stops the app: no step answer is asked for until it is opened again, and the first answer then
/// holds every step taken meanwhile. Handed over as one reading at that moment, the app would read the minutes before it as
/// a stand (src/screens/running/recorder.ts, `standBefore`), and Auto-pause would take the locked minutes off the run's time.
/// So an answer that comes more than `asleepAfterMs` after the one before it is handed over spread evenly across the time
/// between them, a reading each `everyMs` at most: when in those minutes each step was taken is not known, so no stand is
/// made up inside them, and the steps, the distance and the time come out as the iPhone counted them (Kd, 2026-12-11: "just
/// the result when they unlock ned to be correct and updated thatis all"). A time asleep with no step in it stays one reading, a
/// stand the app sees as one. Plain Swift with no iPhone in it, so the Mac checks it (check/ios/main.swift).
struct StepGaps {
  /// Answers are asked for each second; one this much after the last came after a sleep.
  static let asleepAfterMs = 3_000.0
  /// Well under the ten seconds the app reads as a stand (indoorSteps.ts, STEP_PAUSE_MS).
  static let everyMs = 5_000.0
  /// The readings one answer may become: a day asleep, the longest run (RUN_MAX_ELAPSED_MS), is still a reading every
  /// 9.6 seconds, under the ten of a stand; and they fit the module's queue (Steps.mostWaiting) and the app's own limit
  /// of 10,000 a take (phoneStepsSchema).
  static let mostReadings = 9_000

  /// The answer before: when it was asked for (ms since 1970), and the highest total so far.
  private var last: StepReading?

  /// A new listener (Start, the app opened again, or stop): nothing before it.
  mutating func restart() {
    last = nil
  }

  /// The readings an answer becomes: the answer itself, or, after a sleep in which the total rose, the steps between the
  /// answer before and it spread across the time between them, the last reading the answer's own.
  mutating func readings(at: Double, total: Double) -> [StepReading] {
    guard at.isFinite, total.isFinite else { return [] }
    guard let before = last else {
      last = StepReading(at: at, steps: total)
      return [StepReading(at: at, steps: total)]
    }
    // An answer older than the last one is the app's to let go (StepTotals); it changes nothing here.
    guard at > before.at else { return [StepReading(at: at, steps: total)] }
    last = StepReading(at: at, steps: max(total, before.steps))
    let gap = at - before.at
    let gained = total - before.steps
    guard gap > StepGaps.asleepAfterMs, gained > 0 else { return [StepReading(at: at, steps: total)] }
    let parts = min(StepGaps.mostReadings, Int((gap / StepGaps.everyMs).rounded(.up)))
    var out: [StepReading] = []
    var made = before.steps
    for k in 1...parts {
      let share = Double(k) / Double(parts)
      let steps = k == parts ? total : before.steps + (gained * share).rounded(.down)
      guard steps > made else { continue }
      out.append(StepReading(at: k == parts ? at : before.at + gap * share, steps: steps))
      made = steps
    }
    return out
  }
}

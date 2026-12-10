import Foundation

/// Which of an iPhone's step answers reach the app (ROADMAP Stage 5 41c; round one's H1 and L1, the re-check's Low). Each
/// answer is the iPhone's total since one fixed moment (StepStart), which the iPhone keeps through a restart of the app and
/// of the phone, so it can only rise: a lower total is a fault of the answer. The app reads a fall to under half as a phone
/// switched off and on (src/screens/running/indoorSteps.ts, `tallyStep`, right for Android's counter) and would then add
/// steps that are not the run's: so only a higher total, later than the last one kept, is kept, the app opened again
/// included (its `floor`, the last total kept from the same moment). Answers are asked for one a second and come back in
/// their own time, so an answer asked by a listener stopped since, or started again, is let go by its number.
/// Plain Swift with no iPhone in it, so the Mac checks it (check/ios/main.swift).
struct StepTotals {
  private(set) var listener = 0
  private var lastTotal: Double?
  private var lastAt = -Double.infinity

  /// A new listener (Start, or the app opened again), or none (stop): answers asked for before are let go. `floor`: the
  /// last total kept from the same moment before the app was closed, which the first answer must pass. Its number, for
  /// the answers it asks for.
  mutating func restart(floor: Double? = nil) -> Int {
    listener += 1
    lastTotal = floor
    lastAt = -Double.infinity
    return listener
  }

  /// Whether an answer reaches the app: asked for by this listener, later than the last kept, and a higher total. With no
  /// floor, the listener's first answer is kept whatever it is: it is where the run's steps begin.
  mutating func keep(at: Double, total: Double, asked: Int) -> Bool {
    guard asked == listener, at.isFinite, total.isFinite, total >= 0, at > lastAt else { return false }
    if let lastTotal, total <= lastTotal { return false }
    lastAt = at
    lastTotal = total
    return true
  }
}

/// The moment an iPhone counts a run's steps from (the re-check's Low): the moment they were first read, kept on the phone
/// until the run ends, so the app opened again counts from the same moment and its totals go on rising, the steps taken
/// while it was closed among them, as Android's counter's do; never the start of the day, so no earlier step of the day is
/// in any total. The iPhone answers for the last seven days: a moment kept longer than six and a half, or ahead of the
/// phone's clock, is not used.
enum StepStart {
  static let longestSeconds = 6.5 * 24 * 3600

  /// When to count from (seconds since 1970): the moment kept, if there is one still usable, else now.
  static func from(kept: Double?, now: Double) -> Double {
    guard let kept, kept.isFinite, kept <= now, now - kept <= longestSeconds else { return now }
    return kept
  }
}

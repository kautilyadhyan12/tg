import Foundation

/// Which of an iPhone's step answers reach the app (ROADMAP Stage 5 41c; round one's H1 and L1). Each answer is the iPhone's
/// total since a fixed start (the start of the day the listener began), so within one listener it can only rise: a lower
/// total is a fault of the answer, never the phone switched off and on. The app reads a fall to under half as exactly that
/// (src/screens/running/indoorSteps.ts, `tallyStep`, right for Android's counter) and would then add the whole day's steps
/// to the run: so only a higher total, later than the last one kept, is kept. Answers are asked for one a second and come
/// back in their own time, so an answer asked by a listener stopped since, or started again, is let go by its number.
/// Plain Swift with no iPhone in it, so the Mac checks it (check/ios/main.swift).
struct StepTotals {
  private(set) var listener = 0
  private var lastTotal: Double?
  private var lastAt = -Double.infinity

  /// A new listener (Start), or none (stop): answers asked for before are let go. Its number, for the answers it asks for.
  mutating func restart() -> Int {
    listener += 1
    lastTotal = nil
    lastAt = -Double.infinity
    return listener
  }

  /// Whether an answer reaches the app: asked for by this listener, later than the last kept, and a higher total. The
  /// listener's first answer is kept whatever it is: it is where the run's steps begin.
  mutating func keep(at: Double, total: Double, asked: Int) -> Bool {
    guard asked == listener, at.isFinite, total.isFinite, total >= 0, at > lastAt else { return false }
    if let lastTotal, total <= lastTotal { return false }
    lastAt = at
    lastTotal = total
    return true
  }
}

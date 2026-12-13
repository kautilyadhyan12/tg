import Foundation

/// A line handed over ahead (`sayAt`: a planned run's "Now walk" by the clock) is said only near its time (ROADMAP Stage 5
/// 41d). An indoor run with the screen locked: an iPhone stops the app, and every line that fell due meanwhile would be said
/// at once when it is opened, each about a step already past. Let go, the screen says where the run is, and the next line
/// comes at its own time (Kd, 2026-12-11: "voice not comig in lock  is not a problem"). The app says a step it finds
/// begun five seconds or more ago by what is left of it (src/screens/running/recorder.ts, LATE_LINE_MS); a line this late
/// is not said. Plain Swift with no iPhone in it, so the Mac checks it (check/ios/main.swift).
enum LateLine {
  static let mostLateSeconds = 5.0

  /// Whether a line due at `due` (seconds since 1970) is still said at `now`.
  static func said(due: Double, now: Double) -> Bool {
    guard due.isFinite, now.isFinite else { return false }
    return now - due <= mostLateSeconds
  }
}

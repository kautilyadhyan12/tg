import Foundation

/// What the run's voice code knows of one of the phone's voices (AVSpeechSynthesisVoice).
struct VoiceFacts: Equatable {
  let id: String
  /// As Apple writes it: "en-US".
  let language: String
  /// Apple's quality: 1 default, 2 enhanced, 3 premium.
  let quality: Int
  /// One of Apple's novelty voices ("Bells", "Zarvox"), or the person's own Personal Voice: never a run's.
  let novelty: Bool
}

/// The voice a run is said in on an iPhone (ROADMAP Stage 5 41c), as Android's useEnglish (android/.../RunVoiceModule.kt):
/// a Western English voice whatever English the phone itself speaks (Kd, 2026-11-06: a phone in Indian English said the
/// run in a thick Indian accent; "it should be western"). American English, then British, then the phone's own English
/// only where neither is on it, then any English. Of that English, the best voice the person has downloaded (enhanced or
/// premium), else the one Apple gives that English by default. Plain Swift, so the Mac checks it.
enum VoicePick {
  /// The voice's id, or nil when the phone has no English voice. `defaults`: Apple's own voice for each English
  /// (AVSpeechSynthesisVoice(language:)); `own`: the phone's language ("en-IN").
  static func pick(_ voices: [VoiceFacts], defaults: [String: String], own: String) -> String? {
    let usable = voices.filter { !$0.novelty }
    var tries = ["en-US", "en-GB"]
    if own.hasPrefix("en") && !tries.contains(own) { tries.append(own) }
    for language in tries {
      if let id = best(usable.filter { $0.language == language }, preferring: defaults[language]) { return id }
    }
    let others = usable.filter { $0.language.hasPrefix("en") }
    let firstLanguage = others.map(\.language).sorted().first
    return best(others.filter { $0.language == firstLanguage }, preferring: firstLanguage.flatMap { defaults[$0] })
  }

  private static func best(_ voices: [VoiceFacts], preferring fallback: String?) -> String? {
    guard let top = voices.map(\.quality).max() else { return nil }
    let finest = voices.filter { $0.quality == top }.map(\.id).sorted()
    if let fallback, finest.contains(fallback) { return fallback }
    return finest.first
  }
}

// The iPhone voice's own check (ROADMAP Stage 5 41c), run on GitHub's Mac by the iPhone check (.github/workflows/iphone.yml,
// "the run's voice on iPhone"): the real VoicePick.swift and LateLine.swift (41d), compiled with the Mac's own Swift, no
// iPhone. Not built into the app (only modules/run-voice/ios is). Kd, 2026-11-06, of Android's: a phone in Indian English said the run in a thick
// Indian accent, "it should be western". The voice ids are Apple's own, as an iPhone lists them; then the Mac's own voices,
// read from the Mac itself, which Apple's speech shares with the iPhone.

import AVFoundation
import Foundation

var failed = 0

func check(_ name: String, _ ok: Bool, _ said: String) {
  print("\(ok ? "PASS" : "FAIL")  \(name)  (\(said))")
  if !ok { failed += 1 }
}

func voice(_ id: String, _ language: String, _ quality: Int = 1, novelty: Bool = false) -> VoiceFacts {
  VoiceFacts(id: id, language: language, quality: quality, novelty: novelty)
}

let samantha = voice("com.apple.voice.compact.en-US.Samantha", "en-US")
let evan = voice("com.apple.voice.enhanced.en-US.Evan", "en-US", 2)
let zoe = voice("com.apple.voice.premium.en-US.Zoe", "en-US", 3)
let daniel = voice("com.apple.voice.compact.en-GB.Daniel", "en-GB")
let rishi = voice("com.apple.voice.compact.en-IN.Rishi", "en-IN")
let rishiEnhanced = voice("com.apple.voice.enhanced.en-IN.Rishi", "en-IN", 2)
let karen = voice("com.apple.voice.compact.en-AU.Karen", "en-AU")
let thomas = voice("com.apple.voice.compact.fr-FR.Thomas", "fr-FR")
let zarvox = voice("com.apple.speech.synthesis.voice.Zarvox", "en-US", 1, novelty: true)
let bells = voice("com.apple.speech.synthesis.voice.Bells", "en-US", 2, novelty: true)
let defaults = [
  "en-US": samantha.id, "en-GB": daniel.id, "en-IN": rishi.id, "en-AU": karen.id, "fr-FR": thomas.id,
]

func picks(_ name: String, _ voices: [VoiceFacts], own: String, _ expected: String?) {
  let got = VoicePick.pick(voices, defaults: defaults, own: own)
  check(name, got == expected, got ?? "none")
}

picks("a phone in Indian English says the run in American English", [rishi, samantha, daniel], own: "en-IN", samantha.id)
picks("even when the person downloaded a better Indian voice", [rishiEnhanced, rishi, samantha], own: "en-IN", samantha.id)
picks("British where the phone has no American voice", [rishi, daniel], own: "en-IN", daniel.id)
picks("the phone's own English only where neither is on it", [rishi, karen], own: "en-IN", rishi.id)
picks("any English last, for a phone in another language", [thomas, karen], own: "fr-FR", karen.id)
picks("no English voice: nothing, and the Running page says so", [thomas], own: "fr-FR", nil)
picks("a voice the person downloaded before Apple's default", [samantha, evan], own: "en-US", evan.id)
picks("the best they downloaded", [samantha, evan, zoe], own: "en-GB", zoe.id)
picks("Apple's default when nothing better is there", [zarvox, samantha, voice("com.apple.voice.compact.en-US.Fred", "en-US")], own: "en-US", samantha.id)
picks("never a novelty voice or a Personal Voice, however it is rated", [bells, zarvox, daniel], own: "en-US", daniel.id)
picks("the same voice every time, whatever order Apple lists them in", Array([zoe, voice("com.apple.voice.premium.en-US.Ava", "en-US", 3)].reversed()), own: "en-US", "com.apple.voice.premium.en-US.Ava")

// The Mac's own voices, as Apple's speech lists them on this machine: the pick is a Western English voice, never a novelty.
let mac = AVSpeechSynthesisVoice.speechVoices().map { v -> VoiceFacts in
  var novelty = false
  if #available(macOS 14.0, *) { novelty = v.voiceTraits.contains(.isNoveltyVoice) || v.voiceTraits.contains(.isPersonalVoice) }
  return VoiceFacts(id: v.identifier, language: v.language, quality: v.quality.rawValue, novelty: novelty)
}
var macDefaults: [String: String] = [:]
for language in Set(mac.map(\.language)) where language.hasPrefix("en") {
  if let v = AVSpeechSynthesisVoice(language: language) { macDefaults[language] = v.identifier }
}
let macPick = VoicePick.pick(mac, defaults: macDefaults, own: "en-IN")
let picked = mac.first { $0.id == macPick }
let western = mac.contains { $0.language == "en-US" || $0.language == "en-GB" }
check(
  "this Mac's \(mac.count) voices: a phone in Indian English gets \(western ? "an American or British voice" : "an English voice"), never a novelty",
  mac.isEmpty || (picked.map { (western ? ["en-US", "en-GB"].contains($0.language) : $0.language.hasPrefix("en")) && !$0.novelty } ?? false),
  "\(picked.map { "\($0.id), \($0.language), quality \($0.quality)" } ?? "none")"
)

// ── A line the iPhone slept through (LateLine, 41d) ──

// An indoor run with the screen locked: the app stopped, every line handed over ahead falls due meanwhile, and all of them
// would be said at once when it is opened, each about a step already past.
let dueAt = 1_765_000_000.0
check("a line at its time is said", LateLine.said(due: dueAt, now: dueAt), "on time")
check("a line a few seconds late (the phone busy) is still said", LateLine.said(due: dueAt, now: dueAt + 4.9), "4.9 s late")
check("a line just past five seconds late is let go", !LateLine.said(due: dueAt, now: dueAt + 5.1), "5.1 s late")
check("lines the iPhone slept through, minutes ago, are let go", !LateLine.said(due: dueAt, now: dueAt + 25 * 60), "25 minutes late")
check("a line not yet due, the clock set back, is said", LateLine.said(due: dueAt, now: dueAt - 60), "a minute early")
check("a time that is not a number is no line", !LateLine.said(due: .nan, now: dueAt) && !LateLine.said(due: dueAt, now: .infinity), "NaN")

print(failed == 0 ? "All passed." : "\(failed) failed.")
exit(failed == 0 ? 0 : 1)

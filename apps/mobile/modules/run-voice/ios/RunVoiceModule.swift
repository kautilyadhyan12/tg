import AVFoundation
import ExpoModulesCore

// The run's voice on an iPhone (ROADMAP Stage 5 41c; Android's is 37a-ii's, in android/): the same functions under the same
// name, so a run says the same lines at the same moments on both phones. Apple's own speech, in a Western English voice
// (VoicePick.swift). While a line is said the person's music is lowered, and given back once the last line has ended, as
// Android's focus that lets others duck: the phone's sound is set for spoken directions (playback, so the ring switch does
// not silence a run, as Android's guidance sound plays on silent), and the setting the app had before is put back after,
// so a workout's beeps mix with the music again (src/sound/soundNative.ts). A phone call, which may not be talked over,
// lets the line go. Said while the app runs: with the screen locked, 41d's.

public class RunVoiceModule: Module {
  private let voice = RunVoice()

  public func definition() -> ModuleDefinition {
    Name("RunVoice")

    /// Say one line after any still being said.
    AsyncFunction("say") { (text: String) in self.voice.say(text) }.runOnQueue(.main)

    /// Stop at once, and give the music back: the run has ended.
    AsyncFunction("quiet") { self.voice.quiet() }.runOnQueue(.main)

    /// Say each line this many ms from now, in place of the lines handed over before; none, to say none of them (a pause).
    AsyncFunction("sayAt") { (texts: [String], inMs: [Double]) in self.voice.sayAt(texts, inMs) }.runOnQueue(.main)

    /// Android starts its speech engine again ahead of a line; Apple's needs no start. Kept so the app asks both alike.
    AsyncFunction("warm") { self.voice.warm() }.runOnQueue(.main)

    /// The run paused: a line handed over ahead that began a moment ago, and is the only one being said, stops.
    AsyncFunction("hush") { self.voice.hush() }.runOnQueue(.main)

    /// "ok", or "noEnglish" on a phone with no English voice, for the Running page's line. Apple's speech is always there.
    AsyncFunction("check") { () -> String in self.voice.check() }.runOnQueue(.main)

    OnDestroy {
      let voice = self.voice
      DispatchQueue.main.async { voice.quiet() }
    }
  }
}

/// Everything here runs on the main thread: the functions above are sent there, and Apple's answers are brought there.
private final class RunVoice: NSObject, AVSpeechSynthesizerDelegate {
  /// A voice says about 15 letters a second: a line that never ends gives the music back after twice that, and this.
  private static let lineGrace: TimeInterval = 5
  private static let secondsPerLetter: TimeInterval = 0.070
  /// A line handed over ahead stops at a pause this soon after it began (`hush`).
  private static let lateSeconds: TimeInterval = 1.5
  /// When the phone refuses the music back: asked again four times a quarter of a second apart, then each second for a
  /// minute (round one's L2: given up after a second, the music stayed lowered until the next line).
  private static let quickTries = 4
  private static let quickAgain: TimeInterval = 0.25
  private static let slowTries = 60
  private static let slowAgain: TimeInterval = 1

  private var synthesizer: AVSpeechSynthesizer?
  /// The lines given to Apple's speech and not yet ended, by number. The music stays lowered while there are any.
  private var lines: [Int: AVSpeechUtterance] = [:]
  private var lineNo = 0
  /// When the lines given so far should all have been said, on the uptime clock.
  private var queueEnds: TimeInterval = 0
  /// The lines handed over ahead, waiting for their moment.
  private var timed: [DispatchWorkItem] = []
  /// The last of them said, and when (`hush`).
  private var timedLine: Int?
  private var timedAt: TimeInterval = 0
  /// The sound setting the app had before the first line, put back after the last.
  private var before: (category: AVAudioSession.Category, mode: AVAudioSession.Mode, options: AVAudioSession.CategoryOptions)?
  private var picked: AVSpeechSynthesisVoice?

  func say(_ text: String, timedOne: Bool = false) {
    guard let voice = chosenVoice() else { return }
    if lines.isEmpty && !lowerTheMusic() { return }
    let line = AVSpeechUtterance(string: text)
    line.voice = voice
    lineNo += 1
    let id = lineNo
    lines[id] = line
    speaker().speak(line)
    let now = ProcessInfo.processInfo.systemUptime
    queueEnds = max(now, queueEnds) + Double(text.count) * RunVoice.secondsPerLetter * 2
    // A line Apple's speech never ends (its service gone) gives the music back all the same, well after it would have ended.
    DispatchQueue.main.asyncAfter(deadline: .now() + (queueEnds - now) + RunVoice.lineGrace) { [weak self] in self?.ended(id) }
    if timedOne {
      timedLine = id
      timedAt = now
    }
  }

  func sayAt(_ texts: [String], _ inMs: [Double]) {
    for item in timed { item.cancel() }
    timed.removeAll()
    guard !texts.isEmpty, texts.count == inMs.count else { return }
    for (text, ms) in zip(texts, inMs) {
      let due = Date().timeIntervalSince1970 + max(0, ms) / 1000
      // A line the iPhone slept through (the screen locked on an indoor run) is let go, never said late (LateLine, 41d).
      let item = DispatchWorkItem { [weak self] in
        guard LateLine.said(due: due, now: Date().timeIntervalSince1970) else { return }
        self?.say(text, timedOne: true)
      }
      timed.append(item)
      // By the wall clock, which goes on while the phone sleeps.
      DispatchQueue.main.asyncAfter(wallDeadline: .now() + max(0, ms) / 1000, execute: item)
    }
  }

  func warm() {
    _ = speaker()
    _ = chosenVoice()
  }

  func hush() {
    guard let id = timedLine else { return }
    timedLine = nil
    guard ProcessInfo.processInfo.systemUptime - timedAt <= RunVoice.lateSeconds, lines.count == 1, lines[id] != nil else { return }
    synthesizer?.stopSpeaking(at: .immediate)
    lines.removeAll()
    giveTheMusicBack()
  }

  func quiet() {
    for item in timed { item.cancel() }
    timed.removeAll()
    timedLine = nil
    synthesizer?.delegate = nil
    synthesizer?.stopSpeaking(at: .immediate)
    synthesizer = nil
    lines.removeAll()
    queueEnds = 0
    giveTheMusicBack()
  }

  func check() -> String {
    chosenVoice() == nil ? "noEnglish" : "ok"
  }

  // MARK: Apple's answers

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { [weak self] in self?.ended(utterance) }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { [weak self] in self?.ended(utterance) }
  }

  // MARK: Inside

  private func speaker() -> AVSpeechSynthesizer {
    if let synthesizer { return synthesizer }
    let made = AVSpeechSynthesizer()
    made.delegate = self
    synthesizer = made
    return made
  }

  private func ended(_ utterance: AVSpeechUtterance) {
    guard let id = lines.first(where: { $0.value === utterance })?.key else { return }
    ended(id)
  }

  private func ended(_ id: Int) {
    guard lines.removeValue(forKey: id) != nil else { return }
    if lines.isEmpty { giveTheMusicBack() }
  }

  /// The phone's sound set for spoken directions, other sound lowered: false when the phone refuses (a call).
  private func lowerTheMusic() -> Bool {
    let session = AVAudioSession.sharedInstance()
    if before == nil { before = (session.category, session.mode, session.categoryOptions) }
    do {
      try session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers])
      try session.setActive(true)
      return true
    } catch {
      giveTheMusicBack()
      return false
    }
  }

  /// The music back up, and the app's own sound setting as it was. Apple's speech can hold the sound a moment after its
  /// line ends, and the phone then refuses: asked again, unless a new line has begun, so the music is never left lowered.
  private func giveTheMusicBack(tries: Int = 0) {
    guard let was = before else { return }
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setActive(false, options: .notifyOthersOnDeactivation)
    } catch {
      if tries < RunVoice.quickTries + RunVoice.slowTries {
        let wait = tries < RunVoice.quickTries ? RunVoice.quickAgain : RunVoice.slowAgain
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
          guard let self, self.lines.isEmpty else { return }
          self.giveTheMusicBack(tries: tries + 1)
        }
        return
      }
    }
    before = nil
    try? session.setCategory(was.category, mode: was.mode, options: was.options)
  }

  private func chosenVoice() -> AVSpeechSynthesisVoice? {
    if let picked { return picked }
    let all = AVSpeechSynthesisVoice.speechVoices()
    let facts = all.map { voice -> VoiceFacts in
      var novelty = false
      if #available(iOS 17.0, *) {
        novelty = voice.voiceTraits.contains(.isNoveltyVoice) || voice.voiceTraits.contains(.isPersonalVoice)
      }
      return VoiceFacts(id: voice.identifier, language: voice.language, quality: voice.quality.rawValue, novelty: novelty)
    }
    var defaults: [String: String] = [:]
    for language in Set(facts.map(\.language)) where language.hasPrefix("en") {
      if let voice = AVSpeechSynthesisVoice(language: language) { defaults[language] = voice.identifier }
    }
    guard let id = VoicePick.pick(facts, defaults: defaults, own: AVSpeechSynthesisVoice.currentLanguageCode()),
      let voice = AVSpeechSynthesisVoice(identifier: id)
    else { return nil }
    picked = voice
    return voice
  }
}

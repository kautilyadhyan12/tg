import Foundation

/// One notification from the strap, as the app takes it (phoneHeartSamplesSchema): which monitor sent it, when it came
/// (ms since 1970, the phone's clock), and its bytes, which the app's own code reads (packages/shared/src/heartRate.ts).
struct StrapSample: Equatable {
  let device: String
  let at: Double
  let bytes: [Int]
}

/// What the strap code does once a connection drops, or a connection asked for fails.
enum AfterDrop: Equatable {
  /// Called again at once: the iPhone connects it whenever it is back in reach.
  case connectAgain
  /// Given up on for now: called again after `tryAgainSeconds`, never in a loop.
  case tryLater
  /// Not called again by itself: nothing is watched, or its pairing was refused.
  case nothing
  /// Not this connection's: the late answer to one already let go (the same monitor let go and watched again at once).
  case notOurs
}

/// What the iPhone's strap code decides, with no Bluetooth in it, so GitHub's Mac checks it by itself (check/ios/main.swift):
/// the one monitor watched, the readings kept for the app, and when a monitor is called again. Android's rules (37n, 37v) in
/// Android's numbers (android/.../HeartRateModule.kt, `Strap`; apps/mobile/test/iphoneHeartPieces.test.ts holds the two
/// alike). Times are seconds on the phone's uptime clock, handed in.
struct StrapRules {
  /// Connected with no reading for this long, asked or not: let go and connected again.
  static let quietSeconds = 15.0
  /// While the heart rate is being asked for, the iPhone may be showing its own pairing box (a watch asks to be paired
  /// when it is first asked): never cut off while the person reads it, but never left waiting longer than this either.
  static let askingMostSeconds = 60.0
  /// Asking for the heart rate is answered within a connection's few round trips, well inside this; a drop after asking
  /// this long is the person's answer to the iPhone's own pairing box (Cancel, or let go), and a drop sooner a strap that
  /// went out of reach (the re-check's L5: never refused for the rest of the run).
  static let askingBoxSeconds = 1.0
  /// Given up on: called again this often while it is watched.
  static let tryAgainSeconds = 60.0
  /// Connections with no heart rate before it is given up on for now.
  static let noHeartMost = 3
  /// Readings waiting for the app to take them: hours of them at one a second, then the oldest go.
  static let waitingMost = 20_000
  /// The app refuses a whole take that holds a longer notification (phoneHeartSamplesSchema): such a one is let go alone.
  static let bytesMost = 64
  /// Apple's answer when a monitor wanted pairing and the person refused it or let the box go (Core Bluetooth's
  /// CBATTErrorDomain, insufficientAuthentication and insufficientEncryption; the Mac's check reads them from Apple).
  static let pairingErrorDomain = "CBATTErrorDomain"
  static let pairingErrorCodes: Set<Int> = [5, 15]

  /// The monitor watched, by the name this iPhone gives it.
  private(set) var watched: String?
  private(set) var connected = false
  private(set) var noHeart = 0
  private(set) var pairingRefused = false
  /// When the last reading came, or the connection or the answer to asking began.
  private var heardAt = 0.0
  /// When asking for the heart rate began, while no answer has come.
  private var askingSince: Double?
  private var waiting: [StrapSample] = []

  /// The name an iPhone gives a monitor (CBPeripheral.identifier), as it writes it: a UUID in capitals; nil for anything
  /// else (an Android phone's address among them).
  static func idOf(_ said: String) -> String? {
    guard said.count == 36 else { return nil }
    return UUID(uuidString: said)?.uuidString
  }

  /// Whether this failure is a pairing the person did not make.
  static func pairingRefused(domain: String, code: Int) -> Bool {
    domain == pairingErrorDomain && pairingErrorCodes.contains(code)
  }

  func isWatched(_ id: String) -> Bool {
    guard let watched else { return false }
    return StrapRules.idOf(id) == watched
  }

  /// Watch this monitor from now: false, watching nothing, for a name that is not an iPhone's.
  mutating func watch(_ id: String) -> Bool {
    let named = StrapRules.idOf(id)
    watched = named
    connected = false
    noHeart = 0
    pairingRefused = false
    askingSince = nil
    return named != nil
  }

  mutating func unwatch() {
    watched = nil
    connected = false
    askingSince = nil
  }

  /// Connected: the quiet check starts at the connection itself, so one whose services are never read, or whose asking
  /// never began, is let go too (Android's 37v, D2).
  mutating func connectedNow(at now: Double) {
    connected = true
    heardAt = now
    askingSince = nil
  }

  mutating func askingNow(at now: Double) {
    askingSince = now
  }

  /// The monitor said yes to sending its heart rate.
  mutating func askedNow(at now: Double) {
    askingSince = nil
    heardAt = now
  }

  /// One more connection with no heart rate: no heart rate service, or no measurement to ask for.
  mutating func missed() {
    noHeart += 1
    askingSince = nil
  }

  /// Asking for the heart rate failed: a miss, and where Apple says a pairing was not made (the person pressed Cancel in
  /// the iPhone's box, or let it go), its pairing refused.
  mutating func notifyFailed(domain: String, code: Int) {
    missed()
    if StrapRules.pairingRefused(domain: domain, code: code) { pairingRefused = true }
  }

  /// The connection dropped (out of reach, switched off, let go by the quiet check). Dropped while the heart rate was still
  /// being asked for, at least `askingBoxSeconds` after asking began, the iPhone's own pairing box was open or let go: its
  /// pairing refused, so the box is not raised again and again (Android's 37v H2 and N1). Dropped sooner, a miss. A drop
  /// with no connection is the late answer to one already let go.
  mutating func disconnected(at now: Double) -> AfterDrop {
    guard connected else { return .notOurs }
    if let askingSince {
      if now - askingSince >= StrapRules.askingBoxSeconds { pairingRefused = true } else { noHeart += 1 }
    }
    return next()
  }

  /// A connection asked for failed: a miss, so one that fails at once each time falls to a try each minute, never a loop.
  mutating func failedToConnect() -> AfterDrop {
    noHeart += 1
    return next()
  }

  private mutating func next() -> AfterDrop {
    connected = false
    askingSince = nil
    if watched == nil || pairingRefused { return .nothing }
    return noHeart >= StrapRules.noHeartMost ? .tryLater : .connectAgain
  }

  /// Bluetooth switched on again: the monitor is tried afresh, and one whose pairing was refused may ask again.
  mutating func radioOn() {
    connected = false
    noHeart = 0
    pairingRefused = false
    askingSince = nil
  }

  mutating func radioOff() {
    connected = false
    askingSince = nil
  }

  /// Connected and nothing heard for too long: let go and connected again, which asks it for its heart rate again.
  func quiet(at now: Double) -> Bool {
    guard connected else { return false }
    if let askingSince { return now - askingSince >= StrapRules.askingMostSeconds }
    return now - heardAt >= StrapRules.quietSeconds
  }

  /// A notification kept for the app, only from the monitor watched: true when kept.
  mutating func keep(from id: String, atMs: Double, bytes: [Int], now: Double) -> Bool {
    guard let watched, StrapRules.idOf(id) == watched else { return false }
    guard !bytes.isEmpty, bytes.count <= StrapRules.bytesMost, bytes.allSatisfy({ (0...255).contains($0) }) else { return false }
    // A monitor sending its heart rate has its heart rate service: earlier misses no longer count.
    noHeart = 0
    heardAt = now
    waiting.append(StrapSample(device: watched, at: atMs, bytes: bytes))
    if waiting.count > StrapRules.waitingMost { waiting.removeFirst(waiting.count - StrapRules.waitingMost) }
    return true
  }

  /// Every reading since the last take, and forgets them.
  mutating func take() -> [StrapSample] {
    let out = waiting
    waiting.removeAll()
    return out
  }
}

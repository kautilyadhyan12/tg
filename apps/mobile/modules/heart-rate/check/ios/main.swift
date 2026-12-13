// The iPhone strap code's own check (ROADMAP Stage 5 41e), run on GitHub's Mac by the iPhone check
// (.github/workflows/iphone.yml, "the heart strap on iPhone"): the real StrapRules.swift, compiled with the Mac's own Swift,
// no iPhone and no simulator (which has no Bluetooth to connect a strap with). Not built into the app (only
// modules/heart-rate/ios is).
//
//   swiftc -o heart-rate-check ios/StrapRules.swift check/ios/main.swift
//   ./heart-rate-check
//
// The worst thing first (41e's plan): a heart rate that is not the person's shown as theirs (a stranger's strap at the
// gym), or an old one kept as now. So a reading is kept only from the one monitor the person picked, by the name the
// iPhone gives it, and with the phone's time it came at. The names are as Core Bluetooth writes them: a UUID, in capitals;
// an Android phone's address is never one.

import CoreBluetooth
import Foundation

var failed = 0

func check(_ name: String, _ ok: Bool, _ said: String) {
  print("\(ok ? "PASS" : "FAIL")  \(name)  (\(said))")
  if !ok { failed += 1 }
}

/// Two straps' names as an iPhone gives them (CBPeripheral.identifier): the person's own, and a stranger's at the gym.
let mine = "8E2F1A3C-5B7D-4E19-A0C6-3F2B9D1E7A40"
let stranger = "1C9B6F02-77AE-4D3B-9E85-0A4C2E6B1F93"
/// A real Polar H10 notification (polar-ble-sdk issue 265: flags 16, its beat rate, two beat times and a stray 0), the
/// bytes the app's own test reads (test/screens/heartRate.test.tsx).
func polar(_ bpm: Int) -> [Int] { [16, bpm, 25, 3, 15, 3, 0] }
let startMs = 1_765_000_000_000.0

// ── The worst thing: another person's heart rate kept as the person's ──

do {
  var rules = StrapRules()
  check("a monitor is watched by its iPhone name", rules.watch(mine.lowercased()), rules.watched ?? "none")
  check("the name is kept as the iPhone writes it, in capitals", rules.watched == mine, rules.watched ?? "none")
  let strangers = rules.keep(from: stranger, atMs: startMs, bytes: polar(150), now: 1)
  let own = rules.keep(from: mine, atMs: startMs + 1000, bytes: polar(121), now: 2)
  let taken = rules.take()
  check("a stranger's strap near by is never kept", !strangers && taken.allSatisfy { $0.device == mine }, "\(taken.count) kept")
  check(
    "the person's own is kept, its bytes as they came and the phone's time it came at",
    own && taken == [StrapSample(device: mine, at: startMs + 1000, bytes: polar(121))],
    taken.map { "\($0.device.prefix(8)) \($0.at - startMs) \($0.bytes)" }.joined(separator: ", ")
  )
  check("a take hands each reading over once", rules.take().isEmpty, "\(rules.take().count) left")
}

do {
  var rules = StrapRules()
  _ = rules.watch(mine)
  _ = rules.watch(stranger)
  let late = rules.keep(from: mine, atMs: startMs, bytes: polar(130), now: 1)
  check("after another is picked, the first one's late reading is not kept", !late && rules.take().isEmpty, late ? "kept" : "not kept")
  rules.unwatch()
  let none = rules.keep(from: stranger, atMs: startMs, bytes: polar(130), now: 2)
  check("with no monitor watched, no reading is kept", !none && rules.take().isEmpty, none ? "kept" : "not kept")
}

do {
  var rules = StrapRules()
  let android = rules.watch("F8:A6:6F:94:AA:27")
  let empty = rules.watch("")
  let sloppy = rules.watch("8E2F1A3C5B7D4E19A0C63F2B9D1E7A40")
  check("an Android phone's address, nothing, or a name not written as a UUID is watched as nothing", !android && !empty && !sloppy && rules.watched == nil, rules.watched ?? "none")
}

// ── What would lose the person's readings: the app refuses a whole take holding one notification it cannot read ──

do {
  var rules = StrapRules()
  _ = rules.watch(mine)
  let long = rules.keep(from: mine, atMs: startMs, bytes: Array(repeating: 16, count: StrapRules.bytesMost + 1), now: 1)
  let empty = rules.keep(from: mine, atMs: startMs, bytes: [], now: 1)
  let longest = rules.keep(from: mine, atMs: startMs, bytes: Array(repeating: 16, count: StrapRules.bytesMost), now: 1)
  let after = rules.keep(from: mine, atMs: startMs + 1000, bytes: polar(122), now: 2)
  let taken = rules.take()
  check(
    "a notification longer than the app reads, or empty, is let go alone; the ones beside it are kept",
    !long && !empty && longest && after && taken.map(\.bytes.count) == [StrapRules.bytesMost, 7],
    "\(taken.map(\.bytes.count))"
  )
}

do {
  var rules = StrapRules()
  _ = rules.watch(mine)
  for i in 0..<(StrapRules.waitingMost + 5) {
    _ = rules.keep(from: mine, atMs: startMs + Double(i) * 1000, bytes: polar(100 + i % 50), now: Double(i))
  }
  let taken = rules.take()
  check(
    "hours of readings wait for the app; past the most, the oldest go",
    taken.count == StrapRules.waitingMost && taken.first?.at == startMs + 5000 && taken.last?.at == startMs + Double(StrapRules.waitingMost + 4) * 1000,
    "\(taken.count) kept"
  )
}

// ── A strap that stops sending is called again (Android's 37n and 37v, in Android's numbers) ──

do {
  var rules = StrapRules()
  _ = rules.watch(mine)
  check("not connected is never quiet", !rules.quiet(at: 100), "")
  rules.connectedNow(at: 0)
  check("connected and asked nothing yet: quiet after 15 s, never before", !rules.quiet(at: 14.9) && rules.quiet(at: 15), "")
  rules.askingNow(at: 5)
  check(
    "while the iPhone's own pairing box may be open, never cut off; past a minute, let go",
    !rules.quiet(at: 40) && !rules.quiet(at: 64.9) && rules.quiet(at: 65),
    ""
  )
  rules.askedNow(at: 30)
  check("asked and answered: quiet 15 s after the answer", !rules.quiet(at: 44.9) && rules.quiet(at: 45), "")
  _ = rules.keep(from: mine, atMs: startMs, bytes: polar(120), now: 50)
  check("each reading starts the 15 s again", !rules.quiet(at: 64.9) && rules.quiet(at: 65), "")
}

do {
  var rules = StrapRules()
  _ = rules.watch(mine)
  rules.connectedNow(at: 0)
  check("dropped (out of reach, switched off): called again at once", rules.disconnected(at: 100) == .connectAgain, "")
  check("a late answer from a connection already let go is not the new one's", rules.disconnected(at: 100) == .notOurs, "")
  for _ in 0..<StrapRules.noHeartMost { rules.missed() }
  rules.connectedNow(at: 1)
  check("three connections with no heart rate: called again in a minute, never in a loop", rules.disconnected(at: 100) == .tryLater, "")
  rules.connectedNow(at: 2)
  _ = rules.keep(from: mine, atMs: startMs, bytes: polar(120), now: 2)
  check("a reading forgives the misses before it", rules.disconnected(at: 100) == .connectAgain, "")
  let fails = (0..<StrapRules.noHeartMost).map { _ in rules.failedToConnect() }
  check("a connection that fails at once each time falls to a try each minute", fails == [.connectAgain, .connectAgain, .tryLater], "\(fails)")
  rules.radioOn()
  rules.connectedNow(at: 3)
  check("Bluetooth switched on again starts afresh", rules.disconnected(at: 100) == .connectAgain, "")
  rules.connectedNow(at: 4)
  rules.askingNow(at: 4)
  rules.notifyFailed(domain: CBATTErrorDomain, code: CBATTError.Code.insufficientAuthentication.rawValue)
  check("Cancel in the iPhone's pairing box: never called again by itself, so the box is not raised again and again", rules.disconnected(at: 100) == .nothing, "")
  rules.radioOn()
  rules.connectedNow(at: 5)
  check("Bluetooth switched on again may ask again", rules.disconnected(at: 100) == .connectAgain, "")
  rules.connectedNow(at: 6)
  rules.askingNow(at: 6)
  rules.notifyFailed(domain: CBATTErrorDomain, code: CBATTError.Code.insufficientEncryption.rawValue)
  _ = rules.disconnected(at: 100)
  _ = rules.watch(mine)
  rules.connectedNow(at: 7)
  check("picked again, it may ask again", rules.disconnected(at: 100) == .connectAgain, "")
  rules.unwatch()
  check("nothing watched: nothing called", rules.failedToConnect() == .nothing, "")
}

// ── Round one's H1: the iPhone's pairing box, never raised again and again ──

do {
  var unanswered = StrapRules()
  _ = unanswered.watch(mine)
  unanswered.connectedNow(at: 0)
  unanswered.askingNow(at: 1)
  let cut = unanswered.quiet(at: 61)
  check("the pairing box left unanswered: let go after a minute, and never called again by itself", cut && unanswered.disconnected(at: 61) == .nothing, "")

  var dropped = StrapRules()
  _ = dropped.watch(mine)
  dropped.connectedNow(at: 0)
  dropped.askingNow(at: 1)
  check("Cancel in the pairing box seen as the link dropping: never called again by itself", dropped.disconnected(at: 4) == .nothing, "")

  var answered = StrapRules()
  _ = answered.watch(mine)
  answered.connectedNow(at: 0)
  answered.askingNow(at: 1)
  answered.askedNow(at: 1.05)
  check("a strap that gave its heart rate and then dropped is called again, never taken for a refused pairing", answered.disconnected(at: 30) == .connectAgain, "")

  var away = StrapRules()
  _ = away.watch(mine)
  away.connectedNow(at: 0)
  away.askingNow(at: 1)
  let soon = away.disconnected(at: 1 + StrapRules.askingBoxSeconds / 20)
  check(
    "out of reach in the moment asking takes: a miss, called again, never refused for the rest of the run (the re-check's L5)",
    soon == .connectAgain && away.noHeart == 1 && !away.pairingRefused,
    "\(soon)"
  )

  var refused = StrapRules()
  _ = refused.watch(mine)
  refused.connectedNow(at: 0)
  refused.askingNow(at: 1)
  refused.notifyFailed(domain: CBATTErrorDomain, code: CBATTError.Code.writeNotPermitted.rawValue)
  check("asking refused for another reason is a miss, never a refused pairing", refused.disconnected(at: 30) == .connectAgain && refused.noHeart == 1, "")
}

// ── Apple's own answers for a pairing the person refused: the codes are read from the Mac's Core Bluetooth ──

check(
  "Apple's names for a pairing not made are the ones the rules know",
  CBATTErrorDomain == StrapRules.pairingErrorDomain
    && Set([CBATTError.Code.insufficientAuthentication.rawValue, CBATTError.Code.insufficientEncryption.rawValue]) == StrapRules.pairingErrorCodes,
  "\(CBATTErrorDomain) \(StrapRules.pairingErrorCodes.sorted())"
)
check(
  "a refused pairing is told from every other failure",
  StrapRules.pairingRefused(domain: CBATTErrorDomain, code: CBATTError.Code.insufficientAuthentication.rawValue)
    && StrapRules.pairingRefused(domain: CBATTErrorDomain, code: CBATTError.Code.insufficientEncryption.rawValue)
    && !StrapRules.pairingRefused(domain: CBATTErrorDomain, code: CBATTError.Code.writeNotPermitted.rawValue)
    && !StrapRules.pairingRefused(domain: CBErrorDomain, code: CBError.Code.connectionTimeout.rawValue)
    && !StrapRules.pairingRefused(domain: CBErrorDomain, code: CBATTError.Code.insufficientAuthentication.rawValue),
  ""
)

print(failed == 0 ? "All passed." : "\(failed) failed.")
exit(failed == 0 ? 0 : 1)

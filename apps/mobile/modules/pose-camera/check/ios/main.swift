// The iPhone camera code's own check (ROADMAP Stage 5 41g), run on GitHub's Mac by the iPhone check
// (.github/workflows/iphone.yml, "the camera's rules on iPhone"): the real Handover.swift, Ahead.swift and PhoneAxes.swift,
// compiled with the Mac's own Swift, no iPhone and no simulator. Not built into the app (only modules/pose-camera/ios is).
//
//   swiftc -o pose-camera-check ios/Handover.swift ios/Ahead.swift ios/PhoneAxes.swift check/ios/main.swift
//   ./pose-camera-check
//
// Android's own cases (check/HandoverCheck.kt, check/AheadCheck.kt), the worst things first: the camera keeps showing the
// person and never counts again, because an answer that never came holds every later picture back, or two sets were given
// one model; then the numbers the app's code reads, made Android's: an iPhone's gravity read as Android's (upside down, or
// 9.8 times too small, the body's "down" would be wrong and the form check with it).

import Foundation

var failed = 0

func check(_ name: String, _ ok: Bool, _ said: String) {
  print("\(ok ? "PASS" : "FAIL")  \(name)  (\(said))")
  if !ok { failed += 1 }
}

let lostMs: Int64 = 500

func handover(_ most: Int = 2) -> Handover {
  guard let made = Handover(most: most, lostMs: lostMs) else { fatalError("Handover(\(most), \(lostMs)) refused") }
  return made
}

// ── The hand-over (Android's HandoverCheck.kt) ──

/// Who decides which pictures are handed over: the real rule, or 53f's, kept here to measure against.
protocol Gate {
  func mayHand(_ now: Int64) -> Bool
  func handed(_ time: Int64)
  func answered(_ time: Int64, at: Int64)
}

final class Real: Gate {
  let rule: Handover
  init(_ rule: Handover) { self.rule = rule }
  func mayHand(_ now: Int64) -> Bool { rule.mayHand(now) }
  func handed(_ time: Int64) { rule.handed(time) }
  func answered(_ time: Int64, at: Int64) { rule.answered(time, at: at) }
}

/// 53f's rule as it was merged: two out at most, one out half a second is lost.
final class TwoOut: Gate {
  private var out: [Int64] = []
  func mayHand(_ now: Int64) -> Bool {
    while let first = out.first, now - first > lostMs { out.removeFirst() }
    return out.count < 2
  }
  func handed(_ time: Int64) { out.append(time) }
  func answered(_ time: Int64, at: Int64) {
    while let first = out.first, first <= time { out.removeFirst() }
  }
}

struct Minute {
  let copied: Int
  let answers: Int
  let thrown: Int
  let longestHeld: Int64
  let age: Int64
}

/// One minute of camera pictures (`perSecond` a second) handed to the library, which reads each in `readMs` (or, with
/// `uneven`, in turn 20% quicker and 20% slower); with `jumpy`, the camera's gaps in turn 60% and 140% of its own. With no
/// gate, every picture is handed over. `told` false: the gate never hears of an answer, as if every answer were lost.
func minute(_ perSecond: Int64, _ readMs: Int64, _ gate: Gate?, told: Bool = true, uneven: Bool = false, jumpy: Bool = false) -> Minute {
  var reading: Int64 = -1
  var readingEnds: Int64 = 0
  var waiting: Int64 = -1
  var copied = 0
  var answers = 0
  var thrown = 0
  var lastHanded: Int64 = 0
  var longestHeld: Int64 = 0
  var ages: [Int64] = []
  var reads = 0
  func nextRead() -> Int64 {
    reads += 1
    return !uneven ? readMs : (reads % 2 == 0 ? readMs * 6 / 5 : readMs * 4 / 5)
  }
  var k: Int64 = 0
  while true {
    let picture = !jumpy ? k * 1000 / perSecond : (k / 2) * 2000 / perSecond + (k % 2 == 1 ? 600 / perSecond : 0)
    if picture >= 60_000 { break }
    k += 1
    while reading >= 0 && readingEnds <= picture {
      answers += 1
      ages.append(readingEnds - reading)
      if told { gate?.answered(reading, at: readingEnds) }
      reading = waiting
      waiting = -1
      if reading >= 0 { readingEnds += nextRead() }
    }
    if let gate, !gate.mayHand(picture) { continue }
    copied += 1
    if picture - lastHanded > longestHeld { longestHeld = picture - lastHanded }
    lastHanded = picture
    gate?.handed(picture)
    if reading < 0 {
      reading = picture
      readingEnds = picture + nextRead()
    } else {
      if waiting >= 0 { thrown += 1 }
      waiting = picture
    }
  }
  if 60_000 - lastHanded > longestHeld { longestHeld = 60_000 - lastHanded }
  ages.sort()
  return Minute(copied: copied, answers: answers, thrown: thrown, longestHeld: longestHeld, age: ages.isEmpty ? -1 : ages[ages.count / 2])
}

// The worst thing first: answers that never come never stop the camera for good.
do {
  let lost = handover()
  lost.handed(0)
  lost.handed(40)
  check("two out with no answer: the next picture held back", !lost.mayHand(100), "\(lost.outNow) out at 100 ms")
  check("still held back up to the wait", !lost.mayHand(lostMs), "\(lost.outNow) out at \(lostMs) ms")
  check("past the wait, the first is lost and a picture goes through", lost.mayHand(lostMs + 1), "\(lost.outNow) out at \(lostMs + 1) ms")
  for perSecond: Int64 in [20, 30] {
    for readMs: Int64 in [40, 95, 200] {
      let never = minute(perSecond, readMs, Real(handover()), told: false)
      let most = lostMs + 1000 / perSecond + 1
      check(
        "every answer lost, \(perSecond) a second, reading at \(readMs) ms: pictures still go through all minute, never held past the wait",
        never.longestHeld <= most && Int64(never.copied) >= 60_000 / most,
        "\(never.copied) handed over, longest held \(never.longestHeld) ms")
    }
  }
  let stalled = handover()
  var t: Int64 = 0
  for _ in 0..<5 {
    _ = stalled.mayHand(t)
    stalled.handed(t)
    stalled.answered(t, at: t + 2_000)
    for p in stride(from: t + 50, through: t + 2_000, by: 50) { _ = stalled.mayHand(p) }
    t += 2_050
  }
  _ = stalled.mayHand(t)
  stalled.handed(t)
  check("readings learnt at two seconds: a second picture is held back while one is out", !stalled.mayHand(t + 50), "\(stalled.outNow) out")
  stalled.answered(t, at: t + 60)
  check("and the next picture goes through once it is answered", stalled.mayHand(t + 100), "\(stalled.outNow) out")
}

// The rule on its own.
do {
  let two = handover()
  check("nothing out: a picture goes through", two.mayHand(0), "\(two.outNow) out")
  two.handed(0)
  check("one out, nothing learnt yet: a second goes through, to wait, as before 53i", two.mayHand(10), "\(two.outNow) out")
  two.handed(10)
  check("two out: the third is held back", !two.mayHand(20), "\(two.outNow) out")
  two.answered(0, at: 25)
  check("the first answered, the second being read: one that would wait 20 ms is held back", !two.mayHand(30) && two.outNow == 1, "\(two.outNow) out")
  check("one that would wait 5 ms goes through", two.mayHand(45) && two.outNow == 1, "\(two.outNow) out")
  two.handed(45)
  two.answered(45, at: 70)
  check("a later picture answered: the one before it, thrown away, is no longer out", two.outNow == 0, "\(two.outNow) out")
  let hot = handover()
  for p in stride(from: Int64(0), to: 1_000, by: 50) {
    _ = hot.mayHand(p)
    if p % 100 == 0 {
      hot.handed(p)
      hot.answered(p, at: p + 100)
    }
  }
  _ = hot.mayHand(1_000)
  hot.handed(1_000)
  check("learnt 100 ms readings and 50 ms pictures: one that would wait 60 ms is held back", !hot.mayHand(1_040), "\(hot.outNow) out at 1040")
  check("one that would wait 10 ms goes through", hot.mayHand(1_090), "\(hot.outNow) out at 1090")
  let one = handover(1)
  one.handed(0)
  check("one at most: the second is held back", !one.mayHand(10), "\(one.outNow) out")
  check("a hand-over of none is refused", Handover(most: 0, lostMs: lostMs) == nil, "Handover(0, \(lostMs))")
  check("a wait of none is refused", Handover(most: 2, lostMs: 0) == nil, "Handover(2, 0)")
  let recent = Recent(5)
  check("nothing kept: no least, no most", recent.least() == nil && recent.most() == nil, "\(String(describing: recent.least())), \(String(describing: recent.most()))")
  for v: Int64 in [50, 52, 400, 49, 51] { recent.add(v) }
  check("the least and the most of five", recent.least() == 49 && recent.most() == 400, "\(String(describing: recent.least())), \(String(describing: recent.most()))")
  for v: Int64 in [100, 100, 100, 100] { recent.add(v) }
  check("the last five only", recent.least() == 51 && recent.most() == 100, "\(String(describing: recent.least())), \(String(describing: recent.most()))")
}

// In front of the library, at the speeds Android's phone has read at (53a, 53i): no picture copied for nothing, as many
// answers as 53f's rule gave, the picture shown never older.
for perSecond: Int64 in [20, 24, 30] {
  let gap = 1000 / perSecond
  for (uneven, jumpy) in [(false, false), (true, false), (false, true), (true, true)] {
    for readMs: Int64 in [30, 40, 48, 58, 74, 98, 125, 170, 200] {
      let old = minute(perSecond, readMs, TwoOut(), uneven: uneven, jumpy: jumpy)
      let now = minute(perSecond, readMs, Real(handover()), uneven: uneven, jumpy: jumpy)
      let at = "\(perSecond) a second\(jumpy ? " in uneven gaps" : ""), reading at \(readMs) ms\(uneven ? " give or take 20%" : "")"
      check("\(at): no picture copied for nothing", now.thrown == 0 && now.copied - now.answers <= 2, "\(now.copied) copied, \(now.answers) answers, \(now.thrown) thrown")
      check("\(at): at least 97% of 53f's answers", now.answers * 100 >= old.answers * 97, "\(now.answers) against \(old.answers)")
      check("\(at): the picture shown never older than 53f's", now.age <= old.age, "\(now.age) ms against \(old.age) ms")
      if !uneven && !jumpy && readMs > gap * 3 / 2 {
        check("\(at): the picture shown younger than 53f's, by more than half a camera gap", now.age <= old.age - gap / 2, "\(now.age) ms against \(old.age) ms")
        check("\(at): never older than a reading and a camera gap", now.age <= readMs + gap, "\(now.age) ms")
      }
    }
  }
}

// ── The model made ahead (Android's AheadCheck.kt) ──

/// A stand-in model: told apart by itself, as the real ones are, never by an equal number.
final class Stand: CustomStringConvertible {
  let n: Int
  init(_ n: Int) { self.n = n }
  var description: String { "model \(n)" }
}

struct NoModel: Error {}

final class Maker {
  var failing: Bool
  var made = 0
  var closed: [Stand] = []
  lazy var ahead = Ahead<Stand>(
    make: { [unowned self] in
      if self.failing { throw NoModel() }
      self.made += 1
      return Stand(self.made)
    },
    close: { [unowned self] in self.closed.append($0) })
  init(failing: Bool = false) { self.failing = failing }
}

func taken(_ maker: Maker) -> Stand {
  guard let model = try? maker.ahead.take() else { fatalError("no model was made") }
  return model
}

// The worst thing first: no model is ever given to two openings.
do {
  let m = Maker()
  let first = taken(m)
  m.ahead.closed(first, shown: true)
  let second = taken(m)
  check("the second set gets a model of its own, made while the first set's was let go", second !== first && m.made == 2, "first \(first), second \(second)")
  let third = taken(m)
  check("two openings at once each get their own", third !== second, "second \(second), third \(third)")
  m.ahead.closed(second, shown: true)
  check("one closed while another is in use: nothing made ahead yet", !m.ahead.ready && m.made == 3, "\(m.made) made")
  m.ahead.closed(third, shown: true)
  check("none in use: the next one is made ahead", m.ahead.ready && m.made == 4, "\(m.made) made")
  let fourth = taken(m)
  check("and the next opening takes it, made for it alone", fourth.n == 4 && !m.ahead.ready, "took \(fourth)")
}

// Every order of openings and closings, from many threads at once: never one model to two openings.
do {
  let race = Maker()
  let usedLock = NSLock()
  var used: [Stand] = []
  DispatchQueue.concurrentPerform(iterations: 400) { opening in
    let model = taken(race)
    if opening % 3 == 0 {
      race.ahead.unused(model)
    } else {
      usedLock.lock()
      used.append(model)
      usedLock.unlock()
      race.ahead.closed(model, shown: true)
    }
  }
  let different = Set(used.map { ObjectIdentifier($0) }).count
  check("400 openings at once: no model that read a picture given to a second opening", used.count == 266 && different == 266, "\(used.count) used, \(different) different")
  check("and none left counted in use", race.ahead.using == 0, "\(race.ahead.using) in use")
}

do {
  let twice = Maker()
  let a = taken(twice)
  let b = taken(twice)
  twice.ahead.closed(a, shown: true)
  twice.ahead.closed(a, shown: true)
  check("one model closed twice while another is in use: nothing made ahead", !twice.ahead.ready && twice.ahead.using == 1 && twice.made == 2, "\(twice.ahead.using) in use, \(twice.made) made")
  twice.ahead.unused(a)
  check("and handed back unused after it was closed: not kept", !twice.ahead.ready && twice.closed.isEmpty, "ready \(twice.ahead.ready)")
  twice.ahead.closed(Stand(99), shown: true)
  check("a model never taken, given back: nothing", twice.ahead.using == 1 && !twice.ahead.ready, "\(twice.ahead.using) in use")
  twice.ahead.closed(b, shown: true)
  check("the last one in use closed: one made ahead", twice.ahead.ready && twice.made == 3, "\(twice.made) made")

  let hidden = Maker()
  hidden.ahead.closed(taken(hidden), shown: false)
  check("the last one in use closed while the app is in the background: none made ahead", !hidden.ahead.ready && hidden.made == 1 && hidden.ahead.using == 0, "\(hidden.made) made")
  hidden.ahead.closed(taken(hidden), shown: true)
  check("and on the screen again, the next one is made ahead", hidden.ahead.ready && hidden.made == 3, "\(hidden.made) made")

  let drop = Maker()
  drop.ahead.closed(taken(drop), shown: true)
  let kept = drop.made
  drop.ahead.drop()
  check("the one kept ready is let go on drop, and none is kept", !drop.ahead.ready && drop.closed.count == 1 && drop.closed[0].n == kept, "closed \(drop.closed)")
  drop.ahead.drop()
  check("drop with none kept: nothing", drop.closed.count == 1, "closed \(drop.closed)")
  let after = taken(drop)
  check("the next opening after a drop makes its own", after.n == kept + 1, "took \(after)")
  let busy = Maker()
  let inUse = taken(busy)
  busy.ahead.drop()
  check("drop never lets go a model in use", busy.closed.isEmpty && busy.ahead.using == 1, "closed \(busy.closed), using \(inUse)")

  let u = Maker()
  let unusedOne = taken(u)
  u.ahead.unused(unusedOne)
  check("an opening closed before using its model: the model is kept for the next", u.ahead.ready && taken(u) === unusedOne, "kept \(unusedOne)")
  let two = Maker()
  let x = taken(two)
  let y = taken(two)
  two.ahead.unused(x)
  two.ahead.unused(y)
  check("two openings closed before using theirs: the first kept, the second let go, never two kept", two.closed.count == 1 && two.closed[0] === y && taken(two) === x, "closed \(two.closed)")
  let f = Maker(failing: true)
  check("a model that cannot be made: the opening is told", (try? f.ahead.take()) == nil, "take() threw")
  check("and nothing is in use, nothing kept", !f.ahead.ready && f.ahead.using == 0, "ready \(f.ahead.ready), using \(f.ahead.using)")
  f.failing = false
  check("once it can be made again, the next opening has one", taken(f).n == 1, "\(f.made) made")
  let g = Maker()
  let gm = taken(g)
  g.failing = true
  g.ahead.closed(gm, shown: true)
  check("the next one cannot be made as the last closes: nothing kept, nothing thrown", !g.ahead.ready && g.ahead.using == 0, "ready \(g.ahead.ready)")
}

// ── The numbers the app's code reads, made Android's ──

do {
  func near(_ a: [Double], _ b: [Double]) -> Bool { a.count == b.count && zip(a, b).allSatisfy { abs($0 - $1) < 1e-9 } }
  // Apple's gravity as an iPhone reports it, held upright, lying face up, and on its side; Android's own for the same holds.
  let upright = PhoneAxes.androidGravity(x: 0, y: -1, z: 0)
  check("an upright iPhone reads as an upright Android phone: 9.81 up its y", near(upright, [0, 9.80665, 0]), "\(upright)")
  let faceUp = PhoneAxes.androidGravity(x: 0, y: 0, z: -1)
  check("lying face up: 9.81 out of the screen", near(faceUp, [0, 0, 9.80665]), "\(faceUp)")
  let leftSideDown = PhoneAxes.androidGravity(x: -1, y: 0, z: 0)
  check("on its left side: 9.81 along its x, as Android reads it", near(leftSideDown, [9.80665, 0, 0]), "\(leftSideDown)")
  let leaning = PhoneAxes.androidGravity(x: 0.1, y: -0.94, z: -0.33)
  let size = sqrt(leaning.map { $0 * $0 }.reduce(0, +))
  check("a phone leaning back against a wall: Earth's pull, within 2 m/s² of it, so the app trusts it", abs(size - 9.81) <= 2, String(format: "%.3f m/s²", size))

  check("the screen upright: turned 0", PhoneAxes.turn(of: .upright) == 0, "\(PhoneAxes.turn(of: .upright))")
  check("the phone's top to the left: Android's 90", PhoneAxes.turn(of: .topLeft) == 90, "\(PhoneAxes.turn(of: .topLeft))")
  check("upside down: 180", PhoneAxes.turn(of: .upsideDown) == 180, "\(PhoneAxes.turn(of: .upsideDown))")
  check("the phone's top to the right: Android's 270", PhoneAxes.turn(of: .topRight) == 270, "\(PhoneAxes.turn(of: .topRight))")

  // The speeds an iPhone's selfie camera offers in its 640 by 480 picture: one range, from 1 or 2 to 30 or 60.
  let speeds: [(String, [(least: Double, most: Double)], Int?)] = [
    ("1 to 30", [(1, 30)], 24),
    ("2 to 60", [(2, 60)], 24),
    ("1 to 20 only", [(1, 20)], 20),
    ("15 only", [(15, 15)], 15),
    ("30 to 60 only: none slow enough", [(30, 60)], nil),
    ("8 to 14 only: none fast enough", [(8, 14)], nil),
    ("24 only and 15 to 30", [(24, 24), (15, 30)], 24),
    ("none", [], nil),
  ]
  for (name, offered, wanted) in speeds {
    let picked = PhoneAxes.frames(offered: offered)
    check("the camera's speed, offered \(name): \(wanted.map { "\($0) a second" } ?? "its own")", picked == wanted, "\(picked.map { String($0) } ?? "none")")
  }

  // The phone's turning, from its gyroscope at 50 readings a second.
  let spin = Spin()
  check("before any reading: not known", spin.since(now: 1) == nil, "none")
  spin.reading(x: 1, y: 0, z: -0.5, at: 100, seenAt: 200)
  check("the first reading only starts the count: the time before it is not known", spin.since(now: 200.01) == nil, "none")
  for k in 1...50 { spin.reading(x: 1, y: 0, z: -0.5, at: 100 + Double(k) * 0.02, seenAt: 200 + Double(k) * 0.02) }
  let second = spin.since(now: 201.01) ?? []
  check("a second of readings: each turn since the one before added", second.count == 3 && near(second.map { ($0 * 1e6).rounded() / 1e6 }, [1, 0, -0.5]), "\(second)")
  for k in 51...60 { spin.reading(x: 0, y: 2, z: 0, at: 100 + Double(k) * 0.02, seenAt: 200 + Double(k) * 0.02) }
  let after = spin.since(now: 201.21) ?? []
  check("and from then, only the turning since", after.count == 3 && near(after.map { ($0 * 1e6).rounded() / 1e6 }, [0, 0.4, 0]), "\(after)")
  spin.reading(x: 3, y: 0, z: 0, at: 102.0, seenAt: 202.0)
  check("a gap of more than 200 ms between readings: not known", spin.since(now: 202.01) == nil, "none")
  spin.reading(x: 3, y: 0, z: 0, at: 102.02, seenAt: 202.02)
  check("the gyroscope gone quiet since: not known", spin.since(now: 202.5) == nil, "none")
}

print(failed == 0 ? "All passed." : "\(failed) failed.")
exit(failed == 0 ? 0 : 1)

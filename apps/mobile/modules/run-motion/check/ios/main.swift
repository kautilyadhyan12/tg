// The iPhone motion code's own check (ROADMAP Stage 5 41c), run on GitHub's Mac by the iPhone check
// (.github/workflows/iphone.yml, "the run's motion on iPhone"): the real ShakeSeconds.swift, CompassMatrix.swift,
// StepTotals.swift, StepQueue.swift and StepGaps.swift (41d), compiled with the Mac's own Swift, no iPhone and no simulator
// (which has no motion sensor at all). Not built into the app (only modules/run-motion/ios is).
//
//   swiftc -o run-motion-check ios/ShakeSeconds.swift ios/CompassMatrix.swift ios/StepQueue.swift ios/StepTotals.swift \
//     ios/StepGaps.swift check/ios/main.swift
//   ./run-motion-check check/motionsense-seconds.json check/compass-holds.json check/locked-runs.json
//
// The worst thing first (41c's plan): a runner on an iPhone paused by Auto-pause while running, the run saved shorter than
// they ran, because an iPhone gives its acceleration in g where Android gives m/s². So real iPhone recordings from outside
// the code (MotionSense: iPhones in a pocket, tools/iphone-shake-fixture.mjs) must give each second the number 37i's tool
// gives it, the number Auto-pause's limits were measured in, and a jog and a walk must feel moving, standing and sitting
// still.

import Foundation

var failed = 0

func check(_ name: String, _ ok: Bool, _ said: String) {
  print("\(ok ? "PASS" : "FAIL")  \(name)  (\(said))")
  if !ok { failed += 1 }
}

func readJSON(_ path: String) -> [String: Any] {
  guard let data = FileManager.default.contents(atPath: path),
    let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
  else {
    print("FAIL  cannot read \(path)")
    exit(1)
  }
  return object
}

let arguments = CommandLine.arguments
guard arguments.count == 4 else {
  print("Name the three fixtures: check/motionsense-seconds.json check/compass-holds.json check/locked-runs.json")
  exit(1)
}

// ── The worst thing: real iPhone seconds ──

/// Auto-pause's limits (src/screens/running/autoPause.ts, FEEL_STILL_BELOW and FEEL_MOVING_ABOVE), in m/s²; the app's own
/// test holds these two numbers to the ones there (test/iphoneRunPieces.test.ts).
let feelStillBelow = 0.71
let feelMovingAbove = 2.27
/// A whole second on the phone's clock, where the readings begin.
let startMs = 1_765_000_000_000.0

let shakes = readJSON(arguments[1])
let rate = (shakes["readingsPerSecond"] as? Int) ?? 0
let clips = (shakes["clips"] as? [[String: Any]]) ?? []
check("the fixture holds real iPhone seconds", rate == 25 && clips.count == 24, "\(clips.count) clips at \(rate) a second")

var worstGap = 0.0
for clip in clips {
  let person = (clip["person"] as? String) ?? "?"
  let activity = (clip["activity"] as? String) ?? "?"
  let g = ((clip["g"] as? [NSNumber]) ?? []).map(\.doubleValue)
  let expected = ((clip["sd"] as? [NSNumber]) ?? []).map(\.doubleValue)
  var seconds = ShakeSeconds()
  let readings = g.count / 3
  for i in 0..<readings {
    seconds.add(atMs: startMs + Double(i) * 1000 / Double(rate), x: g[i * 3], y: g[i * 3 + 1], z: g[i * 3 + 2])
  }
  // The next second's first reading closes the last one, as the phone's next reading does.
  seconds.add(atMs: startMs + Double(readings) * 1000 / Double(rate), x: 0, y: 0, z: -1)
  let got = seconds.take()
  let sds = got.map(\.sd)
  let gap = zip(sds, expected).map { abs($0 - $1) }.max() ?? .infinity
  worstGap = max(worstGap, gap)
  check(
    "\(person), \(activity): each second's number is 37i's, in m/s²",
    got.count == expected.count && gap < 1e-9 && got.allSatisfy { $0.n == rate },
    sds.map { String(format: "%.2f", $0) }.joined(separator: " ")
  )
  check(
    "\(person), \(activity): each second ends on the phone's clock",
    got.map(\.at) == (1...expected.count).map { startMs + Double($0) * 1000 },
    "\(got.first.map { $0.at - startMs } ?? -1) ms to the first"
  )
  switch activity {
  case "jogging", "walking":
    check("\(person), \(activity): every second feels moving, so Auto-pause never stops the run", sds.allSatisfy { $0 > feelMovingAbove }, "lowest \(String(format: "%.2f", sds.min() ?? 0))")
  default:
    check("\(person), \(activity): every second feels still", sds.allSatisfy { $0 < feelStillBelow }, "highest \(String(format: "%.2f", sds.max() ?? 0))")
  }
}
print("      the largest gap from 37i's numbers: \(worstGap) m/s²")

// ── The shake's other rules, as Android's ──

var few = ShakeSeconds()
for i in 0..<9 { few.add(atMs: startMs + Double(i) * 40, x: 0, y: 0, z: -1) }
few.add(atMs: startMs + 1000, x: 0, y: 0, z: -1)
check("a second with fewer than ten readings is not known, never still", few.take().isEmpty, "9 readings")

var still = ShakeSeconds()
for i in 0...25 { still.add(atMs: startMs + Double(i) * 40, x: 0, y: 0, z: -1) }
let stillSecond = still.take()
check("a phone lying still reads 0", stillSecond.count == 1 && stillSecond[0].sd < 1e-12, "\(stillSecond.map(\.sd))")
check("taken once: nothing left", still.take().isEmpty, "after a take")

var long = ShakeSeconds()
for s in 0...1000 {
  for i in 0..<12 { long.add(atMs: startMs + Double(s) * 1000 + Double(i) * 80, x: 0, y: 0, z: -1) }
}
let kept = long.take()
check("at most 900 seconds wait, the newest kept", kept.count == 900 && kept.last?.at == startMs + 1000 * 1000, "\(kept.count) kept")

var cleared = ShakeSeconds()
for i in 0..<30 { cleared.add(atMs: startMs + Double(i) * 40, x: 0.1 * Double(i % 2), y: 0, z: -1) }
cleared.clear()
for i in 0...25 { cleared.add(atMs: startMs + 5000 + Double(i) * 40, x: 0, y: 0, z: -1) }
check("stopped: what was not taken is forgotten", cleared.take().map(\.at) == [startMs + 6000], "after clear")

// ── The compass: an iPhone's two readings give Android's matrix back ──

let holds = (readJSON(arguments[2])["holds"] as? [[String: Any]]) ?? []
check("the fixture holds the ways a phone is held", holds.count == 9, "\(holds.count) holds")
/// The earth's field in east, north and up (microtesla): north of the equator it dips down, south of it up.
let fields: [(String, Double, Double, Double)] = [("north of the equator", 0, 30, -40), ("south of it", 0, 25, 30), ("at it", 0, 40, -1)]
for hold in holds {
  let name = (hold["name"] as? String) ?? "?"
  let r = ((hold["r"] as? [NSNumber]) ?? []).map(\.doubleValue)
  guard r.count == 9 else {
    check("\(name): a matrix of nine", false, "\(r.count)")
    continue
  }
  // Apple's gravity, in the phone's axes, points down: minus the up row (a phone face up reads z = -1 g).
  let gravity = (x: -r[6], y: -r[7], z: -r[8])
  for (place, e, n, u) in fields {
    // The phone's axes see the field as the matrix turned back: its columns, weighted.
    let field = (x: r[0] * e + r[3] * n + r[6] * u, y: r[1] * e + r[4] * n + r[7] * u, z: r[2] * e + r[5] * n + r[8] * u)
    let got = CompassMatrix.rotation(gravity: gravity, field: field)
    let gap = got.map { zip($0, r).map { abs($0 - $1) }.max() ?? .infinity } ?? .infinity
    check("\(name), \(place): Android's matrix", gap < 1e-9, "largest gap \(gap)")
  }
}
check("a phone falling has no way down", CompassMatrix.rotation(gravity: (0, 0, -0.05), field: (0, 30, -40)) == nil, "0.05 g")
check("a field along gravity gives no way on the ground", CompassMatrix.rotation(gravity: (0, 0, -1), field: (0, 0, -50)) == nil, "straight down")
check("a reading that is not a number is no reading", CompassMatrix.rotation(gravity: (0, 0, -1), field: (.nan, 30, -40)) == nil, "NaN")
check(
  "Apple's calibration on Android's scale",
  [-1, 0, 1, 2, 7].map { CompassMatrix.status(calibration: $0) } == [0, 1, 2, 3, 3],
  "uncalibrated, low, medium, high, other"
)
let gaps: [(Double, Double, Double?)] = [(10, 8, 2), (1, 359, 2), (359, 1, -2), (90, 90, 0), (-1, 80, nil), (100, -1, nil), (185, 0, -175)]
for (trueHeading, magnetic, expected) in gaps {
  let got = CompassMatrix.declination(trueHeading: trueHeading, magneticHeading: magnetic)
  let ok = expected.map { want in got.map { abs($0 - want) < 1e-9 } ?? false } ?? (got == nil)
  check("true \(trueHeading) against magnetic \(magnetic): magnetic north \(expected.map { "\($0)" } ?? "not known") east of true", ok, "\(String(describing: got))")
}

// ── Which step answers reach the app (StepTotals; round one's H1 and L1) ──

/// The totals that reach the app of a listener's answers, each answer (ms, total) asked by `asked` (this listener by default).
func reaching(_ answers: [(Double, Double)], _ totals: inout StepTotals, asked: Int? = nil) -> [Double] {
  let listener = asked ?? totals.listener
  return answers.filter { totals.keep(at: $0.0, total: $0.1, asked: listener) }.map(\.1)
}

var day = StepTotals()
_ = day.restart()
// Round one's trace: one answer of 0 among a treadmill start's. Kept, the app would read a phone switched off and on and
// make the day's 9,000 steps the run's (test/iphoneRunPieces.test.ts runs the app's own tallyStep over both).
check(
  "a total that falls once is let go: the run keeps its 30 steps, never the day's 9,000",
  reaching([(1_000, 9_000), (2_000, 9_010), (3_000, 9_020), (4_000, 0), (5_000, 9_030)], &day) == [9_000, 9_010, 9_020, 9_030],
  "9,000, 9,010, 9,020, 0, 9,030"
)
var same = StepTotals()
_ = same.restart()
check("the same total again is no step", reaching([(1_000, 500), (2_000, 500), (3_000, 501)], &same) == [500, 501], "500, 500, 501")
var late = StepTotals()
_ = late.restart()
check("an answer older than one kept is let go", reaching([(2_000, 500), (1_500, 510), (3_000, 520)], &late) == [500, 520], "out of order")
var first = StepTotals()
_ = first.restart()
check("a listener's first answer is kept whatever it is: where the run's steps begin", reaching([(1_000, 12_345)], &first) == [12_345], "12,345")
var bad = StepTotals()
_ = bad.restart()
check("an answer that is not a number, or below nothing, is let go", reaching([(1_000, .nan), (2_000, -3), (.infinity, 5), (3_000, 7)], &bad) == [7], "NaN, -3, no time")
var again = StepTotals()
let old = again.restart()
_ = reaching([(1_000, 9_000)], &again)
_ = again.restart()
check(
  "Finish, then a new indoor Start the same day: the old listener's late answer is let go, the new one's first is kept",
  reaching([(2_000, 9_050)], &again, asked: old).isEmpty && reaching([(2_500, 9_060)], &again) == [9_060],
  "listener \(old) then \(again.listener)"
)

// The app opened again during the run (the re-check's Low): counted from the same moment, the first answer must pass the
// last total kept before it closed. A first answer a little low, read by the app as a phone switched off and on, would add
// every step the run had counted so far a second time.
var reopened = StepTotals()
_ = reopened.restart(floor: 3_000)
check(
  "opened again: a first answer below the last kept total is let go; the next higher one carries the steps taken meanwhile",
  reaching([(10_000, 2_990), (11_000, 3_000), (12_000, 3_400)], &reopened) == [3_400],
  "kept 3,000 before closing; answers 2,990, 3,000, 3,400"
)

let hour = 3_600.0
let nowS = 1_765_000_000.0
check("a run's first Start counts from now, never the start of the day", StepStart.from(kept: nil, now: nowS) == nowS, "nothing kept")
check("opened again: the same moment as before", StepStart.from(kept: nowS - 2 * hour, now: nowS) == nowS - 2 * hour, "two hours ago")
check("a moment the iPhone no longer answers for (over six and a half days) is not used", StepStart.from(kept: nowS - 7 * 24 * hour, now: nowS) == nowS, "seven days ago")
check("a moment ahead of the phone's clock is not used", StepStart.from(kept: nowS + hour, now: nowS) == nowS, "an hour ahead")
check("a moment that is not a number is not used", StepStart.from(kept: .nan, now: nowS) == nowS, "NaN")

// ── The step queue: Android's own cases (check/StepQueueCheck.kt) ──

func fill(_ queue: inout StepQueue, _ readings: [StepReading]) -> [StepReading] {
  for r in readings { queue.add(at: r.at, steps: r.steps) }
  return queue.take()
}

/// One reading a step at `perMinute`, from `from` ms for `seconds`, the count starting at `total`.
func walk(_ from: Double, _ seconds: Int, _ total: Double, _ perMinute: Int = 170) -> [StepReading] {
  let every = 60_000.0 / Double(perMinute)
  let count = Int(Double(seconds) * 1000 / every)
  return (1...count).map { StepReading(at: from + Double($0) * every, steps: total + Double($0)) }
}

func gapsOf(_ kept: [StepReading]) -> [Double] { zip(kept.dropFirst(), kept).map { $0.at - $1.at } }

func inOrder(_ kept: [StepReading]) -> Bool { zip(kept.dropFirst(), kept).allSatisfy { $0.at >= $1.at && $0.steps >= $1.steps } }

func shape(_ name: String, _ readings: [StepReading], _ stands: [Double]) {
  var queue = StepQueue(most: 900)
  let kept = fill(&queue, readings)
  check("\(name): no more than 900 kept", kept.count <= 900, "\(readings.count) readings, \(kept.count) kept")
  check("\(name): the first reading kept", kept.first == readings.first, "\(String(describing: kept.first))")
  check("\(name): the last total kept, so every step counts", kept.last == readings.last, "\(String(describing: kept.last))")
  check("\(name): in order, totals never fall", inOrder(kept), "checked \(kept.count - 1) pairs")
  let long = gapsOf(kept).filter { $0 >= 10_000 }
  check("\(name): one gap of ten seconds or more for each stand", long.count == stands.count, "found \(long.map { $0 / 1000 }) s")
  for (i, stand) in stands.enumerated() {
    let g = i < long.count ? long[i] : .nan
    check("\(name): stand \(i + 1) keeps its length (within 2 s)", g >= stand && g <= stand + 2_000, "\(g / 1000) s for \(stand / 1000) s")
  }
  let walking = gapsOf(kept).sorted(by: >).dropFirst(stands.count).first ?? 0
  check("\(name): no new gap of ten seconds while walking", walking < 10_000, String(format: "longest %.2f s", walking / 1000))
}

var under = StepQueue(most: 900)
let small = walk(0, 60, 8_000)
check("under the limit: every reading handed over", fill(&under, small) == small, "\(small.count) readings")
check("under the limit: empty after a take", under.count == 0, "\(under.count) left")

let a = walk(0, 12 * 60, 8_000)
let b = walk(a[a.count - 1].at + 120_000, 11 * 60, a[a.count - 1].steps)
shape("walk, stand, walk", a + b, [120_000])

shape("a stand straight after the first reading", [StepReading(at: 0, steps: 8_000)] + walk(300_000, 15 * 60, 8_000), [300_000])

let p = walk(0, 20 * 60, 8_000, 100)
let q = walk(p[p.count - 1].at + 60_000, 20 * 60, p[p.count - 1].steps, 100)
let third = walk(q[q.count - 1].at + 30_000, 20 * 60, q[q.count - 1].steps, 100)
shape("an hour with two stands", p + q + third, [60_000, 30_000])

var hours = StepQueue(most: 900)
let fourHours = walk(0, 4 * 3600, 8_000)
let unlooked = fill(&hours, fourHours)
check("four hours nobody looked: no more than 900 kept", unlooked.count <= 900, "\(unlooked.count) kept")
check("four hours nobody looked: the first and the last kept", unlooked.first == fourHours.first && unlooked.last == fourHours.last, "first and last")
check("four hours nobody looked: in order", inOrder(unlooked), "pairs")
check(
  "four hours nobody looked: the gaps grow evenly, none past half a minute",
  (gapsOf(unlooked).max() ?? 0) < 30_000,
  String(format: "longest %.2f s", (gapsOf(unlooked).max() ?? 0) / 1000)
)

let batch = (1...1_000).map { StepReading(at: $0 <= 200 ? 5_000 : 5_000 + Double($0 - 200) * 400, steps: 8_000 + Double($0)) }
shape("a batch at one moment, then walking", batch, [])

// ── The steps of a locked iPhone (StepGaps, 41d) ──

// The worst thing first (41d's plan): a runner on a treadmill locks their iPhone, the app is stopped, and at unlock every
// step of the locked minutes comes in one answer. Handed over as one reading, the app reads the minutes before it as a stand
// and Auto-pause takes them, and their steps, off the run. So the iPhone is asked for its own total at each mark of the time
// asleep. The cases are the contract with the app's own test (check/locked-runs.json, tools/locked-runs-fixture.mjs;
// test/screens/iphoneLocked.test.tsx feeds the recorder exactly these readings): the Swift must make every one of them.

/// The readings an answer becomes, StepGaps' sleep filled from `totals` (the iPhone's answers at its marks).
func readingsOf(_ answer: StepAnswer, totals: [Double?]) -> [StepReading] {
  switch answer {
  case .readings(let readings): return readings
  case .slept(let sleep): return StepGaps.filled(sleep, totals: totals)
  }
}

func marksOf(_ answer: StepAnswer) -> [Double] {
  if case .slept(let sleep) = answer { return sleep.marks }
  return []
}

let locked = readJSON(arguments[3])
let lockedCases = (locked["cases"] as? [[String: Any]]) ?? []
check("the fixture holds the locked runs", lockedCases.count == 4 && (locked["everyMs"] as? Double) == StepGaps.everyMs, "\(lockedCases.count) cases")
for lockedCase in lockedCases {
  let name = (lockedCase["name"] as? String) ?? "?"
  let from = ((lockedCase["from"] as? [NSNumber]) ?? []).map(\.doubleValue)
  let to = ((lockedCase["to"] as? [NSNumber]) ?? []).map(\.doubleValue)
  let asked: [Double?] = ((lockedCase["totals"] as? [Any]) ?? []).map { ($0 as? NSNumber)?.doubleValue }
  let expected: [StepReading] = ((lockedCase["readings"] as? [[NSNumber]]) ?? []).map { StepReading(at: $0[0].doubleValue, steps: $0[1].doubleValue) }
  guard from.count == 2, to.count == 2 else {
    check("\(name): read", false, "no from or to")
    continue
  }
  var gaps = StepGaps()
  _ = gaps.answer(at: from[0], total: from[1])
  let answer = gaps.answer(at: to[0], total: to[1])
  check("\(name): a sleep with a mark every 5 s, as many as the iPhone answered for", marksOf(answer).count == asked.count, "\(marksOf(answer).count) marks")
  let made = readingsOf(answer, totals: asked)
  check("\(name): exactly the readings the app's test is fed", made == expected, "\(made.count) readings, \(expected.count) expected")
  check("\(name): the totals whole and rising, the last the iPhone's own", inOrder(made) && made.allSatisfy { $0.steps == $0.steps.rounded() } && (made.last?.steps ?? 0) <= to[1], "last \(String(describing: made.last))")
}

let runningCase: [StepReading] = ((lockedCases.first?["readings"] as? [[NSNumber]]) ?? []).map { StepReading(at: $0[0].doubleValue, steps: $0[1].doubleValue) }
let runningLongest: Double = gapsOf(runningCase).max() ?? .infinity
check("running all 25 minutes: no gap of ten seconds, which the app would read as a stand", runningLongest < 10_000, "longest \(runningLongest / 1000) s")
let standingCase: [StepReading] = ((lockedCases.count > 1 ? lockedCases[1]["readings"] as? [[NSNumber]] : nil) ?? []).map { StepReading(at: $0[0].doubleValue, steps: $0[1].doubleValue) }
let standingLast: Double = standingCase.last?.at ?? 0
check(
  "10 minutes running then 15 standing: the readings stop at the 10 minutes (round one, H2), never spread across the stand",
  standingCase.count == 120 && abs(standingLast - (1_765_000_061_000 + 600_000)) < 1,
  "\(standingCase.count) readings, the last at \((standingLast - 1_765_000_061_000) / 1000) s"
)

var stoodGaps = StepGaps()
_ = stoodGaps.answer(at: 1_000, total: 500)
let stoodAnswer = stoodGaps.answer(at: 601_000, total: 500)
check("locked with no step taken: one answer, nothing to fill, so the app sees the stand", stoodAnswer == .readings([StepReading(at: 601_000, steps: 500)]), "\(stoodAnswer)")

var onGaps = StepGaps()
let onAnswers: [(Double, Double)] = [(1_000, 10), (2_000, 13), (3_000, 16), (5_900, 20)]
var onSleeps = 0
for answer in onAnswers {
  if case .slept = onGaps.answer(at: answer.0, total: answer.1) { onSleeps += 1 }
}
check("the screen on, an answer each second: no sleep, each as it came", onSleeps == 0, "2.9 s is not asleep")

var dayGaps = StepGaps()
_ = dayGaps.answer(at: 0, total: 0)
let dayMs: Double = 24 * 3_600_000
let dayMarks: [Double] = marksOf(dayGaps.answer(at: dayMs, total: 100_000))
let dayLongest: Double = gapsOf(dayMarks.map { StepReading(at: $0, steps: 0) }).max() ?? .infinity
check(
  "asleep a whole day, the longest run: no more marks than readings the app takes, none ten seconds apart",
  dayMarks.count < StepGaps.mostReadings && dayLongest < 10_000,
  "\(dayMarks.count) marks, \(dayLongest / 1000) s apart"
)

// The app opened again after the iPhone closed it while locked (round one, H1): the last reading kept before it closed is
// where the time away is filled from, never a new listener's single reading carrying every step.
var reopenedGaps = StepGaps()
reopenedGaps.restart(from: StepReading(at: 1_765_000_061_000, steps: 9_180))
let reopenedAnswer = reopenedGaps.answer(at: 1_765_001_561_000, total: 13_680)
check("opened again after the iPhone closed it: the time away is a sleep to fill", marksOf(reopenedAnswer).count == 299, "\(marksOf(reopenedAnswer).count) marks")
var freshGaps = StepGaps()
freshGaps.restart()
check("a new Start: its first answer is one reading, nothing filled from before it", freshGaps.answer(at: 900_000, total: 4_000) == .readings([StepReading(at: 900_000, steps: 4_000)]), "one")

var outOfOrder = StepGaps()
_ = outOfOrder.answer(at: 10_000, total: 500)
let older = outOfOrder.answer(at: 9_000, total: 498)
let laterMarks: [Double] = marksOf(outOfOrder.answer(at: 70_000, total: 680))
check(
  "an answer older than the last one changes nothing: the next sleep is filled from the last answer",
  older == .readings([StepReading(at: 9_000, steps: 498)]) && laterMarks.count == 11 && laterMarks.first == 15_000,
  "\(laterMarks.count) marks from \(String(describing: laterMarks.first))"
)

var notNumbers = StepGaps()
check("an answer that is not a number is no reading", notNumbers.answer(at: .nan, total: 5) == .readings([]) && notNumbers.answer(at: 1_000, total: .infinity) == .readings([]), "NaN")

let shortSleep = StepSleep(from: StepReading(at: 0, steps: 100), to: StepReading(at: 4_000, steps: 112), marks: [])
check("a sleep shorter than a mark: the answer itself", StepGaps.filled(shortSleep, totals: []) == [StepReading(at: 4_000, steps: 112)], "4 s")
let missing = StepSleep(from: StepReading(at: 0, steps: 100), to: StepReading(at: 15_000, steps: 130), marks: [5_000, 10_000])
check("a mark the iPhone gave no total for: spread evenly", StepGaps.filled(missing, totals: [110, nil]) == StepGaps.spread(missing), "nil")
check("a total lower than the one before (the count catching up): held at the one before", StepGaps.filled(missing, totals: [115, 112]) == [StepReading(at: 5_000, steps: 115), StepReading(at: 15_000, steps: 130)], "115, 112")

print(failed == 0 ? "All passed." : "\(failed) failed.")
exit(failed == 0 ? 0 : 1)

import Foundation
import HealthKit

// The Mac's check of Apple Health's numbers and rules (ROADMAP Stage 5 41f-i and 41f-ii), compiled with the Mac's own Swift against
// Apple's own HealthKit and the module's own rules (ios/AppleHealthReads.swift), no simulator. The app's rules (packages/shared/src/appleHealth.ts) name each of Apple's workout kinds and
// workout events by its number: each is compiled here by its name, and its number must be Apple's. Every kind Apple's
// iPhone SDK names (the file handed in, one name a line, read from the SDK's headers by iphone.yml) must be one of them,
// so a kind Apple adds is decided (a run, a gym workout, or passed over) before it is met.
// The app's tests hold this list and the rules' alike (apps/mobile/test/iphoneAppleHealth.test.ts).

let kinds: [(String, HKWorkoutActivityType, UInt)] = [
  ("americanFootball", .americanFootball, 1),
  ("archery", .archery, 2),
  ("australianFootball", .australianFootball, 3),
  ("badminton", .badminton, 4),
  ("baseball", .baseball, 5),
  ("basketball", .basketball, 6),
  ("bowling", .bowling, 7),
  ("boxing", .boxing, 8),
  ("climbing", .climbing, 9),
  ("cricket", .cricket, 10),
  ("crossTraining", .crossTraining, 11),
  ("curling", .curling, 12),
  ("cycling", .cycling, 13),
  ("dance", .dance, 14),
  ("danceInspiredTraining", .danceInspiredTraining, 15),
  ("elliptical", .elliptical, 16),
  ("equestrianSports", .equestrianSports, 17),
  ("fencing", .fencing, 18),
  ("fishing", .fishing, 19),
  ("functionalStrengthTraining", .functionalStrengthTraining, 20),
  ("golf", .golf, 21),
  ("gymnastics", .gymnastics, 22),
  ("handball", .handball, 23),
  ("hiking", .hiking, 24),
  ("hockey", .hockey, 25),
  ("hunting", .hunting, 26),
  ("lacrosse", .lacrosse, 27),
  ("martialArts", .martialArts, 28),
  ("mindAndBody", .mindAndBody, 29),
  ("mixedMetabolicCardioTraining", .mixedMetabolicCardioTraining, 30),
  ("paddleSports", .paddleSports, 31),
  ("play", .play, 32),
  ("preparationAndRecovery", .preparationAndRecovery, 33),
  ("racquetball", .racquetball, 34),
  ("rowing", .rowing, 35),
  ("rugby", .rugby, 36),
  ("running", .running, 37),
  ("sailing", .sailing, 38),
  ("skatingSports", .skatingSports, 39),
  ("snowSports", .snowSports, 40),
  ("soccer", .soccer, 41),
  ("softball", .softball, 42),
  ("squash", .squash, 43),
  ("stairClimbing", .stairClimbing, 44),
  ("surfingSports", .surfingSports, 45),
  ("swimming", .swimming, 46),
  ("tableTennis", .tableTennis, 47),
  ("tennis", .tennis, 48),
  ("trackAndField", .trackAndField, 49),
  ("traditionalStrengthTraining", .traditionalStrengthTraining, 50),
  ("volleyball", .volleyball, 51),
  ("walking", .walking, 52),
  ("waterFitness", .waterFitness, 53),
  ("waterPolo", .waterPolo, 54),
  ("waterSports", .waterSports, 55),
  ("wrestling", .wrestling, 56),
  ("yoga", .yoga, 57),
  ("barre", .barre, 58),
  ("coreTraining", .coreTraining, 59),
  ("crossCountrySkiing", .crossCountrySkiing, 60),
  ("downhillSkiing", .downhillSkiing, 61),
  ("flexibility", .flexibility, 62),
  ("highIntensityIntervalTraining", .highIntensityIntervalTraining, 63),
  ("jumpRope", .jumpRope, 64),
  ("kickboxing", .kickboxing, 65),
  ("pilates", .pilates, 66),
  ("snowboarding", .snowboarding, 67),
  ("stairs", .stairs, 68),
  ("stepTraining", .stepTraining, 69),
  ("wheelchairWalkPace", .wheelchairWalkPace, 70),
  ("wheelchairRunPace", .wheelchairRunPace, 71),
  ("taiChi", .taiChi, 72),
  ("mixedCardio", .mixedCardio, 73),
  ("handCycling", .handCycling, 74),
  ("discSports", .discSports, 75),
  ("fitnessGaming", .fitnessGaming, 76),
  ("cardioDance", .cardioDance, 77),
  ("socialDance", .socialDance, 78),
  ("pickleball", .pickleball, 79),
  ("cooldown", .cooldown, 80),
  ("swimBikeRun", .swimBikeRun, 82),
  ("transition", .transition, 83),
  ("underwaterDiving", .underwaterDiving, 84),
  ("other", .other, 3000),
]

let events: [(String, HKWorkoutEventType, Int)] = [
  ("pause", .pause, 1),
  ("resume", .resume, 2),
  ("lap", .lap, 3),
  ("marker", .marker, 4),
  ("motionPaused", .motionPaused, 5),
  ("motionResumed", .motionResumed, 6),
  ("segment", .segment, 7),
  ("pauseOrResumeRequest", .pauseOrResumeRequest, 8),
]

var failed = 0
func check(_ ok: Bool, _ what: String) {
  print(ok ? "PASS" : "FAIL", what)
  if !ok { failed += 1 }
}

for (name, kind, number) in kinds {
  check(kind.rawValue == number, "the workout kind \(name) is Apple's \(number) (it is \(kind.rawValue))")
}
for (name, event, number) in events {
  check(event.rawValue == number, "the workout event \(name) is Apple's \(number) (it is \(event.rawValue))")
}

// Which of Apple's answers mean "nothing allowed" (no workouts, never a fault) and which mean Apple Health could not be read
// now (round one): a locked iPhone's must fail the whole read, so nothing is sent half-read and it is tried again at the
// next open (AppleHealthReads.swift, compiled here with Apple's own HealthKit).
let answers: [(String, HKError.Code, Bool)] = [
  ("not allowed", .errorAuthorizationDenied, true),
  ("never asked", .errorAuthorizationNotDetermined, true),
  ("no data", .errorNoData, true),
  ("Apple Health locked with the iPhone", .errorDatabaseInaccessible, false),
  ("no Apple Health on this device", .errorHealthDataUnavailable, false),
  ("a question it could not take", .errorInvalidArgument, false),
]
for (said, code, nothing) in answers {
  check(AppleHealthReads.nothingAllowed(HKError(code)) == nothing, "Apple's \"\(said)\" is \(nothing ? "nothing allowed" : "a read that failed")")
}
check(!AppleHealthReads.nothingAllowed(NSError(domain: NSCocoaErrorDomain, code: 4)), "an error that is not Apple Health's is a read that failed")

// What Apple's box is asked about (41f-ii): everything at Set up, each kind alone at its own Allow, and nothing else.
check(AppleHealthReads.all.count == 7, "Set up asks Apple about 7 kinds (it asks about \(AppleHealthReads.all.count))")
check(AppleHealthReads.kinds("all") == AppleHealthReads.all, "\"all\" is everything KWAZO reads")
check(AppleHealthReads.kinds("steps") == [HKQuantityType(.stepCount)], "Allow on the Steps box asks about Steps alone")
check(AppleHealthReads.kinds("weight") == [HKQuantityType(.bodyMass)], "Allow on Body asks about Weight alone")
check(AppleHealthReads.kinds("workouts") == AppleHealthReads.workouts, "Allow on Runs from a watch asks about workouts alone")
check(AppleHealthReads.kinds("sleep") == nil, "a word the rules do not know asks about nothing")

// A weighing in kilograms whatever unit its app saved it in, by Apple's own sum (41f-ii): 176.4 lb and 12.6 st are 80.01 kg.
let pounds = AppleHealthReads.kilograms(HKQuantity(unit: .pound(), doubleValue: 176.4))
let stones = AppleHealthReads.kilograms(HKQuantity(unit: .stone(), doubleValue: 12.6))
let grams = AppleHealthReads.kilograms(HKQuantity(unit: .gram(), doubleValue: 80_010))
check(abs(pounds - 80.0137) < 0.001, "176.4 lb is 80.01 kg (it is \(pounds))")
check(abs(stones - 80.0137) < 0.001, "12.6 st is 80.01 kg (it is \(stones))")
check(abs(grams - 80.01) < 0.000_001, "80,010 g is 80.01 kg (it is \(grams))")

// The iPhone's own days for steps (41f-ii), as Android's LocalDate names them.
let iso = ISO8601DateFormatter()
func at(_ text: String) -> Date { iso.date(from: text) ?? Date(timeIntervalSince1970: 0) }
let york = AppleHealthReads.dayCalendar(TimeZone(identifier: "America/New_York") ?? .current)
let kolkata = AppleHealthReads.dayCalendar(TimeZone(identifier: "Asia/Kolkata") ?? .current)
// A Buddhist or Japanese calendar on the iPhone never names another year: the days are the Gregorian calendar's.
var buddhist = Calendar(identifier: .buddhist)
buddhist.timeZone = TimeZone(identifier: "Asia/Bangkok") ?? .current
check(buddhist.component(.year, from: at("2026-12-14T06:00:00Z")) == 2569, "a Buddhist calendar names 2026 as 2569 (why the days are the Gregorian calendar's)")
check(AppleHealthReads.dayName(at("2026-12-14T06:00:00Z"), AppleHealthReads.dayCalendar(TimeZone(identifier: "Asia/Bangkok") ?? .current)) == "2026-12-14", "the iPhone's day in Bangkok is 2026-12-14")
check(AppleHealthReads.dayName(at("2026-12-14T20:00:00Z"), kolkata) == "2026-12-15", "1:30 am in India on the 15th is the 15th")
check(AppleHealthReads.dayName(at("2026-12-14T03:00:00Z"), york) == "2026-12-13", "10 pm in New York on the 13th is the 13th")
// The step days are the iPhone's own: the Gregorian calendar in its time zone now (round one: nothing checked the module's).
NSTimeZone.default = TimeZone(identifier: "Asia/Kolkata") ?? .current
check(AppleHealthReads.stepCalendar().identifier == .gregorian, "the step days are the Gregorian calendar's")
check(AppleHealthReads.stepCalendar().timeZone == TimeZone.current, "the step days are in the iPhone's own time zone (\(TimeZone.current.identifier))")
// KWAZO's own weighings are never read back as a scale's (round one: nothing checked the module's filter).
check(!AppleHealthReads.fromOthers("com.kwazo.app", own: "com.kwazo.app"), "a weighing KWAZO saved itself is passed over")
check(AppleHealthReads.fromOthers("com.withings.wiScaleNG", own: "com.kwazo.app"), "a scale's weighing is read")
// The day the clocks go forward in New York (8 March 2026) is 23 hours long, and still one day.
if let window = AppleHealthReads.stepWindow(2, now: at("2026-03-09T16:00:00Z"), york) {
  check(window.start == at("2026-03-08T05:00:00Z"), "two days in New York begin at midnight on 8 March (\(window.start))")
  check(window.end == at("2026-03-10T04:00:00Z"), "and end at midnight on 10 March, 47 hours later (\(window.end))")
} else {
  check(false, "two days in New York have a window")
}
let thirty = AppleHealthReads.stepWindow(30, now: at("2026-12-14T06:00:00Z"), kolkata)
check(thirty.map { kolkata.dateComponents([.day], from: $0.start, to: $0.end).day == 30 } ?? false, "30 days asked are 30 days read")
let most = AppleHealthReads.stepWindow(400, now: at("2026-12-14T06:00:00Z"), kolkata)
check(most.map { kolkata.dateComponents([.day], from: $0.start, to: $0.end).day == AppleHealthReads.mostStepDays } ?? false, "never more days than the schema takes")
let none = AppleHealthReads.stepWindow(0, now: at("2026-12-14T06:00:00Z"), kolkata)
check(none.map { kolkata.dateComponents([.day], from: $0.start, to: $0.end).day == 1 } ?? false, "no days asked is today alone")
// A day's total in whole steps; a day no app saved steps in, or a total no count can be, is left out.
let day = at("2026-12-13T18:30:00Z")
check((AppleHealthReads.stepDay(day, 4210.4, kolkata)?[1] as? Double) == 4210, "4,210.4 steps are 4,210")
check((AppleHealthReads.stepDay(day, 4210.4, kolkata)?[0] as? String) == "2026-12-14", "the total is the day it began on in India")
check(AppleHealthReads.stepDay(day, nil, kolkata) == nil, "a day with no steps is left out")
check(AppleHealthReads.stepDay(day, -3, kolkata) == nil, "a total under nothing is left out")
check(AppleHealthReads.stepDay(day, .nan, kolkata) == nil, "a total that is no number is left out")

// The folder of health files is kept out of the person's backups (40f): marked by the module's own code and read back from
// the disk, the mark still there once a file has been written into it and another moved over that one, as the app does.
let health = FileManager.default.temporaryDirectory.appendingPathComponent("kwazo health \(UUID().uuidString)", isDirectory: true)
try? FileManager.default.createDirectory(at: health, withIntermediateDirectories: true)
check(!BackupMark.isOut(health.path), "a folder nobody marked would be backed up")
check(BackupMark.keepOut(health.absoluteString), "the folder of health files is marked out of the backup")
let kept = health.appendingPathComponent("steps.json")
let next = health.appendingPathComponent("steps.json.next")
try? "one".write(to: kept, atomically: false, encoding: .utf8)
try? "two".write(to: next, atomically: false, encoding: .utf8)
try? FileManager.default.removeItem(at: kept)
try? FileManager.default.moveItem(at: next, to: kept)
check((try? String(contentsOf: kept, encoding: .utf8)) == "two", "the file moved over the old one is the one read")
check(BackupMark.isOut(health.path), "the folder is still out of the backup after its files changed")
check(!BackupMark.keepOut("https://example.com/health"), "an address that is no file's is never said to be marked")
check(!BackupMark.keepOut(health.appendingPathComponent("not there").absoluteString), "a folder that is not there is never said to be marked")
try? FileManager.default.removeItem(at: health)

// Every kind the iPhone SDK names, as "HKWorkoutActivityTypeRunning": named in the rules, by its Swift name ("running").
if CommandLine.arguments.count > 1 {
  let listed = Set(kinds.map { $0.0 })
  guard let text = try? String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8) else {
    print("FAIL the SDK's list of kinds could not be read")
    exit(1)
  }
  let names = text.split(separator: "\n").map { String($0).trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
  check(names.count >= kinds.count, "the SDK names \(names.count) kinds, the rules \(kinds.count)")
  for full in names {
    let bare = String(full.dropFirst("HKWorkoutActivityType".count))
    let name = bare.prefix(1).lowercased() + bare.dropFirst()
    check(listed.contains(name), "the SDK's \(full) is in the rules")
  }
} else {
  print("FAIL no list of the SDK's kinds was handed in")
  failed += 1
}

print(failed == 0 ? "Apple Health's numbers: all PASS" : "Apple Health's numbers: \(failed) FAIL")
exit(failed == 0 ? 0 : 1)

import Foundation
import HealthKit

// The Mac's check of Apple Health's numbers and rules (ROADMAP Stage 5 41f-i), compiled with the Mac's own Swift against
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

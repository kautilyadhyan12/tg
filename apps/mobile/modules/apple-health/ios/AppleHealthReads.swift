import Foundation
import HealthKit

// What KWAZO reads from Apple Health on an iPhone (ROADMAP Stage 5 41f-i and 41f-ii), and the rules every read keeps: the
// kinds asked for, the most of each read, which of Apple's answers means "nothing allowed" (no workouts, never a fault)
// and which means Apple Health could not be read now (a locked iPhone: the whole read fails, and nothing is sent
// half-read), a route of the workout's own app, Apple's totals, a workout as it is handed over, the iPhone's own days for
// steps, and a weighing in kilograms whatever unit it was saved in. No Expo here: the Mac's check compiles this file with
// Apple's own HealthKit and runs its rules (check/ios/main.swift).

/// What KWAZO reads, and the rules every read keeps.
enum AppleHealthReads {
  /// Workouts, their routes, heart rate, distance on foot and active calories (41f-i): never sleep, heart rate variability
  /// or anything else (ROADMAP item 40, Kd 2026-11-12).
  static let workouts: Set<HKObjectType> = [
    HKObjectType.workoutType(),
    HKSeriesType.workoutRoute(),
    HKQuantityType(.heartRate),
    HKQuantityType(.distanceWalkingRunning),
    HKQuantityType(.activeEnergyBurned),
  ]
  /// Each day's steps, as Apple Health adds up the iPhone's and a watch's (41f-ii).
  static let steps: Set<HKObjectType> = [
    HKQuantityType(.stepCount),
  ]
  /// The weighings a smart scale's app saved (41f-ii).
  static let weight: Set<HKObjectType> = [
    HKQuantityType(.bodyMass),
  ]
  /// Everything KWAZO reads: Set up asks for it in Apple's one box.
  static let all = workouts.union(steps).union(weight)

  /// What Apple's box is asked about, by the app's own word for it: everything at Set up, or one kind on its own (Allow on
  /// the Steps box or on Body, where it was never asked about); nil for a word it does not know.
  static func kinds(_ what: String) -> Set<HKObjectType>? {
    switch what {
    case "all": return all
    case "workouts": return workouts
    case "steps": return steps
    case "weight": return weight
    default: return nil
    }
  }

  /// As APPLE_MOST in packages/shared/src/appleHealth.ts, whose schemas take no more.
  static let mostWorkouts = 5000
  static let mostReadings = 200_000
  static let mostSpans = 20_000
  static let mostPlaces = 200_000
  /// As STEP_DAYS_READ (and one) and WEIGH_INS_READ_MOST in packages/shared, whose schemas take no more.
  static let mostStepDays = 31
  static let mostWeighings = 2000
  static let oldestFirst = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
  static let newestFirst = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)

  /// The iPhone's own days, as Android's LocalDate names them: the Gregorian calendar whatever calendar the person reads (a
  /// Buddhist or Japanese one would name another year), in the iPhone's time zone.
  static func dayCalendar(_ zone: TimeZone) -> Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    return calendar
  }

  /// The days steps are counted in: the iPhone's own, in its time zone now.
  static func stepCalendar() -> Calendar {
    dayCalendar(.current)
  }

  /// Whether a weighing was saved by another app than KWAZO: KWAZO saves nothing, but a copy that did would never be read
  /// back as a scale's.
  static func fromOthers(_ bundleId: String, own: String?) -> Bool {
    bundleId != own
  }

  /// "2026-12-14": the day `date` falls on.
  static func dayName(_ date: Date, _ calendar: Calendar) -> String {
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }

  /// The last `count` days, today last (at most `mostStepDays`): from the start of the first to the start of tomorrow, each
  /// day as long as the clock made it (23 or 25 hours where the clocks change).
  static func stepWindow(_ count: Int, now: Date, _ calendar: Calendar) -> (start: Date, end: Date)? {
    let days = min(max(count, 1), mostStepDays)
    let today = calendar.startOfDay(for: now)
    guard let start = calendar.date(byAdding: .day, value: -(days - 1), to: today), let end = calendar.date(byAdding: .day, value: 1, to: today) else { return nil }
    return (start, end)
  }

  /// One day's total as handed over, `[day, steps]`, in whole steps; nil for a day no app saved steps in.
  static func stepDay(_ start: Date, _ total: Double?, _ calendar: Calendar) -> [Any]? {
    guard let total = total, total.isFinite, total >= 0 else { return nil }
    return [dayName(start, calendar), total.rounded()]
  }

  /// A weight in kilograms, whatever unit its app saved it in (pounds, stones): Apple's own sum, never the app's figure.
  static func kilograms(_ weight: HKQuantity) -> Double {
    weight.doubleValue(for: .gramUnit(with: .kilo))
  }

  /// A weighing as it is handed over (`phoneAppleWeighInsSchema`).
  static func weighing(_ sample: HKQuantitySample) -> [Any] {
    let source = sample.sourceRevision
    return [sample.uuid.uuidString, epochMs(sample.startDate), kilograms(sample.quantity), source.source.bundleIdentifier, source.source.name, orNull(source.productType)]
  }

  /// Apple's answer where KWAZO may read nothing, or was never answered: no workouts, never a fault.
  static func nothingAllowed(_ error: Error) -> Bool {
    guard let hk = error as? HKError else { return false }
    return hk.code == .errorAuthorizationDenied || hk.code == .errorAuthorizationNotDetermined || hk.code == .errorNoData
  }

  /// A route from the workout's own app that lies inside it (a minute's slack at each end).
  static func inside(_ route: HKSample, _ w: HKWorkout) -> Bool {
    route.sourceRevision.source.bundleIdentifier == w.sourceRevision.source.bundleIdentifier
      && route.startDate >= w.startDate.addingTimeInterval(-60) && route.endDate <= w.endDate.addingTimeInterval(60)
  }

  /// Apple's total for the workout, where it keeps one: its statistics, else what an older app saved with it.
  static func total(_ w: HKWorkout, _ id: HKQuantityTypeIdentifier, _ unit: HKUnit) -> Double? {
    if let sum = w.statistics(for: HKQuantityType(id))?.sumQuantity() { return sum.doubleValue(for: unit) }
    let saved = id == .distanceWalkingRunning ? w.totalDistance : id == .activeEnergyBurned ? w.totalEnergyBurned : nil
    return saved?.doubleValue(for: unit)
  }

  static func header(_ w: HKWorkout, hasRoute: Bool) -> [String: Any] {
    let source = w.sourceRevision
    return [
      "id": w.uuid.uuidString,
      "app": source.source.bundleIdentifier,
      "appName": source.source.name,
      "device": orNull(source.productType),
      "kind": Double(w.workoutActivityType.rawValue),
      "indoor": orNull(w.metadata?[HKMetadataKeyIndoorWorkout] as? Bool),
      "startMs": epochMs(w.startDate),
      "endMs": epochMs(w.endDate),
      "route": hasRoute,
    ]
  }
}

func epochMs(_ date: Date) -> Double {
  (date.timeIntervalSince1970 * 1000).rounded()
}

func orNull<T>(_ value: T?) -> Any {
  value.map { $0 as Any } ?? NSNull()
}

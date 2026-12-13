import Foundation
import HealthKit

// What KWAZO reads from Apple Health on an iPhone (ROADMAP Stage 5 41f-i), and the rules every read keeps: the kinds asked
// for, the most of each read, which of Apple's answers means "nothing allowed" (no workouts, never a fault) and which means
// Apple Health could not be read now (a locked iPhone: the whole read fails, and nothing is sent half-read), a route of
// the workout's own app, Apple's totals, and a workout as it is handed over. No Expo here: the Mac's check compiles this
// file with Apple's own HealthKit and runs its rules (check/ios/main.swift).

/// What KWAZO reads, and the rules every read keeps.
enum AppleHealthReads {
  /// Workouts, their routes, heart rate, distance on foot and active calories: never sleep, heart rate variability or
  /// anything else (ROADMAP item 40, Kd 2026-11-12). Steps and weight come with 41f-ii.
  static let all: Set<HKObjectType> = [
    HKObjectType.workoutType(),
    HKSeriesType.workoutRoute(),
    HKQuantityType(.heartRate),
    HKQuantityType(.distanceWalkingRunning),
    HKQuantityType(.activeEnergyBurned),
  ]
  /// As APPLE_MOST in packages/shared/src/appleHealth.ts, whose schemas take no more.
  static let mostWorkouts = 5000
  static let mostReadings = 200_000
  static let mostSpans = 20_000
  static let mostPlaces = 200_000
  static let oldestFirst = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)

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

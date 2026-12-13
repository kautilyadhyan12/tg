import CoreLocation
import ExpoModulesCore
import HealthKit
import UIKit

// Runs and gym workouts from Apple Health on an iPhone (ROADMAP Stage 5 41f-i), Health Connect's twin (Android's is in
// modules/health-connect): a watch's own app (Apple's Workout app, Garmin Connect, Strava, ...) saves the workout in Apple
// Health, and this reads it so the app can bring it into Your runs, Today and Progress.
//
// It only reads and hands over, as Android's does: which workouts are runs and gym workouts, the app's name and the pauses
// are decided by the app's own code (packages/shared/src/appleHealth.ts, src/watch/appleHealthNative.ts), where they are
// tested. Nothing here writes to Apple Health, and nothing reads with the app closed.
//
// Apple never tells an app what the person allowed it to read: a kind left off reads as no workouts at all. `asked` says
// only whether Apple's box has been answered; whether KWAZO reads at all is each person's own Set up, kept by the app
// (src/watch/healthLink.ts), since an app cannot take Apple's permission back.
//
// `workouts` lists the workouts begun in a stretch of time, light, each with whether a route from the same app lies inside
// it; `workout` reads one whole: its route (the workout's own), its events, and the heart rate, distance and active
// calories ITS OWN app saved over its time (another app's numbers for the same minutes are never mixed in), with the totals
// Apple keeps for it.

public class AppleHealthModule: Module {
  private let store = HKHealthStore()

  public func definition() -> ModuleDefinition {
    Name("AppleHealth")

    /// "available" where this device keeps Apple Health; "none" where it does not.
    Function("status") { () -> String in
      HKHealthStore.isHealthDataAvailable() ? "available" : "none"
    }

    /// This app's own bundle id: a workout it saved itself is never brought in.
    Function("ownApp") { () -> String in
      Bundle.main.bundleIdentifier ?? ""
    }

    /// Whether Apple's box has been answered for everything KWAZO reads (never what was allowed: Apple never says).
    AsyncFunction("asked") { (promise: Promise) in
      guard HKHealthStore.isHealthDataAvailable() else {
        promise.resolve(false)
        return
      }
      self.store.getRequestStatusForAuthorization(toShare: [], read: AppleHealthReads.all) { status, error in
        promise.resolve(error == nil && status == .unnecessary)
      }
    }

    /// Apple's own box, a switch for each kind KWAZO reads; shown only for kinds it has not asked about before. Answered
    /// when it closes, with whether it was shown and answered (never what was allowed).
    AsyncFunction("ask") { (promise: Promise) in
      guard HKHealthStore.isHealthDataAvailable() else {
        promise.resolve(false)
        return
      }
      self.store.requestAuthorization(toShare: [], read: AppleHealthReads.all) { done, _ in
        promise.resolve(done)
      }
    }

    /// The workouts begun between two times (epoch ms), oldest first, as `phoneAppleWorkoutsSchema`.
    AsyncFunction("workouts") { (fromMs: Double, toMs: Double, promise: Promise) in
      self.workouts(fromMs: fromMs, toMs: toMs, promise: promise)
    }

    /// One workout whole, as `phoneAppleWholeSchema`; null where it is gone.
    AsyncFunction("workout") { (id: String, promise: Promise) in
      self.workout(id: id, promise: promise)
    }

    /// Apple's Health app, where the person sees and changes what KWAZO may read.
    Function("openHealth") { () -> Bool in
      guard let url = URL(string: "x-apple-health://") else { return false }
      DispatchQueue.main.async { UIApplication.shared.open(url) }
      return true
    }
  }

  private func workouts(fromMs: Double, toMs: Double, promise: Promise) {
    guard HKHealthStore.isHealthDataAvailable(), fromMs.isFinite, toMs.isFinite, toMs > fromMs else {
      promise.resolve([[String: Any]]())
      return
    }
    let start = Date(timeIntervalSince1970: fromMs / 1000)
    let end = Date(timeIntervalSince1970: toMs / 1000)
    let begun = HKQuery.predicateForSamples(withStart: start, end: end, options: [.strictStartDate])
    let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: begun, limit: AppleHealthReads.mostWorkouts, sortDescriptors: [AppleHealthReads.oldestFirst]) { _, samples, error in
      if let error = error, !AppleHealthReads.nothingAllowed(error) {
        promise.reject("ERR_APPLE_HEALTH", "Apple Health could not be read now")
        return
      }
      let found = (samples ?? []).compactMap { $0 as? HKWorkout }
      if found.isEmpty {
        promise.resolve([[String: Any]]())
        return
      }
      // The routes saved over the same time, read once for all: a workout has one where its own app saved one inside it.
      let over = HKQuery.predicateForSamples(withStart: start, end: end.addingTimeInterval(86_400), options: [])
      let routes = HKSampleQuery(sampleType: HKSeriesType.workoutRoute(), predicate: over, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, routeSamples, _ in
        let all = routeSamples ?? []
        promise.resolve(found.map { w in AppleHealthReads.header(w, hasRoute: all.contains { AppleHealthReads.inside($0, w) }) })
      }
      self.store.execute(routes)
    }
    store.execute(query)
  }

  private func workout(id: String, promise: Promise) {
    guard HKHealthStore.isHealthDataAvailable(), let uuid = UUID(uuidString: id) else {
      promise.resolve(nil as Any?)
      return
    }
    let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: HKQuery.predicateForObject(with: uuid), limit: 1, sortDescriptors: nil) { _, samples, error in
      if let error = error, !AppleHealthReads.nothingAllowed(error) {
        promise.reject("ERR_APPLE_HEALTH", "Apple Health could not be read now")
        return
      }
      guard let w = samples?.first as? HKWorkout else {
        promise.resolve(nil as Any?)
        return
      }
      self.whole(w, promise: promise)
    }
    store.execute(query)
  }

  /// The workout with its route, its events, and its own app's heart rate, distance and active calories over its time.
  /// Anything Apple Health could not read now (the iPhone locked) fails the whole read, never a run sent with part of it.
  private func whole(_ w: HKWorkout, promise: Promise) {
    let gathered = Gathered()
    let group = DispatchGroup()
    let own = NSCompoundPredicate(andPredicateWithSubpredicates: [
      HKQuery.predicateForObjects(from: w.sourceRevision.source),
      HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: []),
    ])

    group.enter()
    quantities(.heartRate, own, most: AppleHealthReads.mostReadings) { found, failed in
      let bpm = HKUnit.count().unitDivided(by: .minute())
      gathered.change { parts in
        parts.heart = found.map { [ms($0.startDate), $0.quantity.doubleValue(for: bpm)] }
        parts.failed = parts.failed || failed
      }
      group.leave()
    }
    group.enter()
    quantities(.distanceWalkingRunning, own, most: AppleHealthReads.mostSpans) { found, failed in
      gathered.change { parts in
        parts.distance = found.map { [ms($0.startDate), ms($0.endDate), $0.quantity.doubleValue(for: .meter())] }
        parts.failed = parts.failed || failed
      }
      group.leave()
    }
    group.enter()
    quantities(.activeEnergyBurned, own, most: AppleHealthReads.mostSpans) { found, failed in
      gathered.change { parts in
        parts.kcal = found.map { [ms($0.startDate), ms($0.endDate), $0.quantity.doubleValue(for: .kilocalorie())] }
        parts.failed = parts.failed || failed
      }
      group.leave()
    }
    group.enter()
    let routes = HKSampleQuery(sampleType: HKSeriesType.workoutRoute(), predicate: HKQuery.predicateForObjects(from: w), limit: HKObjectQueryNoLimit, sortDescriptors: [AppleHealthReads.oldestFirst]) { _, found, error in
      if let error = error, !AppleHealthReads.nothingAllowed(error) {
        gathered.change { $0.failed = true }
        group.leave()
        return
      }
      self.places(ArraySlice((found ?? []).compactMap { $0 as? HKWorkoutRoute }), into: gathered) { group.leave() }
    }
    store.execute(routes)

    group.notify(queue: .global(qos: .userInitiated)) {
      let parts = gathered.now
      if parts.failed {
        promise.reject("ERR_APPLE_HEALTH", "Apple Health could not be read now")
        return
      }
      var out = AppleHealthReads.header(w, hasRoute: !parts.points.isEmpty)
      out["points"] = parts.points
      out["events"] = (w.workoutEvents ?? []).map { [Double($0.type.rawValue), ms($0.dateInterval.start), ms($0.dateInterval.end)] }
      out["heart"] = parts.heart
      out["distance"] = parts.distance
      out["kcal"] = parts.kcal
      out["distanceM"] = orNull(AppleHealthReads.total(w, .distanceWalkingRunning, .meter()))
      out["kcalTotal"] = orNull(AppleHealthReads.total(w, .activeEnergyBurned, .kilocalorie()))
      promise.resolve(out)
    }
  }

  private func quantities(_ id: HKQuantityTypeIdentifier, _ predicate: NSPredicate, most: Int, _ done: @escaping ([HKQuantitySample], Bool) -> Void) {
    let query = HKSampleQuery(sampleType: HKQuantityType(id), predicate: predicate, limit: most, sortDescriptors: [AppleHealthReads.oldestFirst]) { _, found, error in
      let failed = error.map { !AppleHealthReads.nothingAllowed($0) } ?? false
      done((found ?? []).compactMap { $0 as? HKQuantitySample }, failed)
    }
    store.execute(query)
  }

  /// Each route's places in turn, oldest first, up to the most a run keeps; `done` once, when the last has come.
  private func places(_ routes: ArraySlice<HKWorkoutRoute>, into gathered: Gathered, done: @escaping () -> Void) {
    guard let route = routes.first else {
      done()
      return
    }
    var over = false
    let query = HKWorkoutRouteQuery(route: route) { query, locations, finished, error in
      if over { return }
      if let error = error, !AppleHealthReads.nothingAllowed(error) {
        over = true
        gathered.change { $0.failed = true }
        self.store.stop(query)
        done()
        return
      }
      gathered.change { parts in
        for place in locations ?? [] where parts.points.count < AppleHealthReads.mostPlaces {
          let sure: Any = place.horizontalAccuracy >= 0 ? place.horizontalAccuracy : NSNull()
          parts.points.append([ms(place.timestamp), place.coordinate.latitude, place.coordinate.longitude, sure])
        }
      }
      if finished || error != nil {
        over = true
        self.places(routes.dropFirst(), into: gathered, done: done)
      }
    }
    store.execute(query)
  }
}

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
      "startMs": ms(w.startDate),
      "endMs": ms(w.endDate),
      "route": hasRoute,
    ]
  }
}

/// What the queries of one workout bring back, kept under a lock: each answers on a queue of Apple's own.
private struct WholeParts {
  var points: [[Any]] = []
  var heart: [[Double]] = []
  var distance: [[Double]] = []
  var kcal: [[Double]] = []
  var failed = false
}

private final class Gathered {
  private let lock = NSLock()
  private var parts = WholeParts()

  func change(_ work: (inout WholeParts) -> Void) {
    lock.lock()
    work(&parts)
    lock.unlock()
  }

  var now: WholeParts {
    lock.lock()
    defer { lock.unlock() }
    return parts
  }
}

private func ms(_ date: Date) -> Double {
  (date.timeIntervalSince1970 * 1000).rounded()
}

private func orNull<T>(_ value: T?) -> Any {
  value.map { $0 as Any } ?? NSNull()
}

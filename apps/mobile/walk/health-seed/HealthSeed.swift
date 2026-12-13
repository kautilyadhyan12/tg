import CoreLocation
import HealthKit
import SwiftUI

// THE WALK'S HELPER FOR APPLE HEALTH (ROADMAP Stage 5 41f-i). Never part of KWAZO, never on a real iPhone: built on GitHub's
// Mac for the pretend iPhone alone (build.sh), it saves into that iPhone's Apple Health what a watch's app would, so the walk
// can picture KWAZO bringing it in: an outdoor run of 30 hours ago with its route, its heart rate, its distance, its active
// calories and a pause; a strength workout of 3 hours ago; and a walk of 6 hours ago, which KWAZO passes over.
// Apple's box asks first; the walk answers it as a person would (flows/health-seed.yaml). It says "Saved 3" when done.
//
// Built a second time as "Health Other" (build.sh), it is another app: it saves a heart rate of 199 over the run's minutes,
// and nothing else, saying "Saved other". KWAZO reads a run's heart rate from the run's own app alone, so the run's page
// never shows 199 (screens/33-apple-health.yaml: round one's test of that filter, which the laptop cannot run).

@main
struct HealthSeedApp: App {
  var body: some Scene {
    WindowGroup { SeedView() }
  }
}

struct SeedView: View {
  @State private var said = "Saving…"

  var body: some View {
    Text(said).font(.title).padding()
      .task { said = await seed() }
  }
}

private let store = HKHealthStore()
private let heart = HKQuantityType(.heartRate)
private let distance = HKQuantityType(.distanceWalkingRunning)
private let energy = HKQuantityType(.activeEnergyBurned)
private let bpm = HKUnit.count().unitDivided(by: .minute())

/// The run's start, for both copies: 30 hours before now, to the minute, so the other's readings cover the same minutes.
private func runStart() -> Date {
  let now = Date()
  return now.addingTimeInterval(-30 * 3600 - now.timeIntervalSince1970.truncatingRemainder(dividingBy: 60))
}

private func seed() async -> String {
  guard HKHealthStore.isHealthDataAvailable() else { return "No Apple Health" }
  if Bundle.main.bundleIdentifier?.hasSuffix(".healthother") == true { return await other() }
  do {
    try await store.requestAuthorization(toShare: [HKObjectType.workoutType(), HKSeriesType.workoutRoute(), heart, distance, energy], read: [])
    // Hours before now, clear of the walk's own workout of 26 hours ago (apps/api/tools/iphone-walk.ts), which a watch's
    // workout over the same time would be taken for.
    let now = Date()
    try await run(at: runStart())
    try await workout(.traditionalStrengthTraining, indoor: true, at: now.addingTimeInterval(-3 * 3600), minutes: 45)
    try await workout(.walking, indoor: false, at: now.addingTimeInterval(-6 * 3600), minutes: 20)
    return "Saved 3"
  } catch {
    return "Not saved: \(error.localizedDescription)"
  }
}

/// Another app's heart rate of 199 each 10 seconds over the run's 31 minutes, a minute either side.
private func other() async -> String {
  do {
    try await store.requestAuthorization(toShare: [heart], read: [])
    let start = runStart().addingTimeInterval(-60)
    let readings = stride(from: 0.0, through: 33 * 60, by: 10.0).map { second in
      HKQuantitySample(type: heart, quantity: HKQuantity(unit: bpm, doubleValue: 199), start: start.addingTimeInterval(second), end: start.addingTimeInterval(second))
    }
    try await store.save(readings)
    return "Saved other"
  } catch {
    return "Not saved: \(error.localizedDescription)"
  }
}

/// 31 minutes around a park, about 5 km, paused for 90 seconds at the twelfth minute, as a watch saves one.
private func run(at start: Date) async throws {
  let minutes = 31.0
  let end = start.addingTimeInterval(minutes * 60)
  let configuration = HKWorkoutConfiguration()
  configuration.activityType = .running
  configuration.locationType = .outdoor
  let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
  try await builder.beginCollection(at: start)
  var samples: [HKSample] = []
  for minute in 0..<Int(minutes) {
    let from = start.addingTimeInterval(Double(minute) * 60)
    let to = from.addingTimeInterval(60)
    let paused = minute == 12
    samples.append(HKQuantitySample(type: distance, quantity: HKQuantity(unit: .meter(), doubleValue: paused ? 0 : 166), start: from, end: to))
    samples.append(HKQuantitySample(type: energy, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: paused ? 1 : 11), start: from, end: to))
    for tick in stride(from: 0.0, to: 60.0, by: 10.0) {
      let at = from.addingTimeInterval(tick)
      samples.append(HKQuantitySample(type: heart, quantity: HKQuantity(unit: bpm, doubleValue: 128 + Double((minute * 7 + Int(tick)) % 30)), start: at, end: at))
    }
  }
  try await builder.addSamples(samples)
  let pauseAt = start.addingTimeInterval(12 * 60)
  let resumeAt = pauseAt.addingTimeInterval(90)
  try await builder.addWorkoutEvents([
    HKWorkoutEvent(type: .motionPaused, dateInterval: DateInterval(start: pauseAt, duration: 0), metadata: nil),
    HKWorkoutEvent(type: .motionResumed, dateInterval: DateInterval(start: resumeAt, duration: 0), metadata: nil),
  ])
  try await builder.addMetadata([HKMetadataKeyIndoorWorkout: false])
  try await builder.endCollection(at: end)
  guard let saved = try await builder.finishWorkout() else { throw SeedError.notSaved }
  // The route: a loop of 800 m across, a place every 5 seconds, still while paused.
  let centre = CLLocationCoordinate2D(latitude: 51.5073, longitude: -0.1657)
  var places: [CLLocation] = []
  var angle = 0.0
  for second in stride(from: 0.0, through: minutes * 60, by: 5.0) {
    let at = start.addingTimeInterval(second)
    if !(at >= pauseAt && at < resumeAt) { angle += 5 * 2.78 / 2500 * 2 * .pi }
    let coordinate = CLLocationCoordinate2D(latitude: centre.latitude + 0.0036 * sin(angle), longitude: centre.longitude + 0.0058 * cos(angle))
    places.append(CLLocation(coordinate: coordinate, altitude: 20, horizontalAccuracy: 5, verticalAccuracy: 5, timestamp: at))
  }
  let route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
  try await route.insertRouteData(places)
  _ = try await route.finishRoute(with: saved, metadata: nil)
}

/// A workout of `minutes` with its heart rate each half minute and its active calories each five minutes.
private func workout(_ kind: HKWorkoutActivityType, indoor: Bool, at start: Date, minutes: Int) async throws {
  let configuration = HKWorkoutConfiguration()
  configuration.activityType = kind
  configuration.locationType = indoor ? .indoor : .outdoor
  let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
  try await builder.beginCollection(at: start)
  var samples: [HKSample] = []
  for half in 0..<(minutes * 2) {
    let at = start.addingTimeInterval(Double(half) * 30)
    samples.append(HKQuantitySample(type: heart, quantity: HKQuantity(unit: bpm, doubleValue: 105 + Double((half * 11) % 40)), start: at, end: at))
  }
  for five in stride(from: 0, to: minutes, by: 5) {
    let from = start.addingTimeInterval(Double(five) * 60)
    samples.append(HKQuantitySample(type: energy, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: 30), start: from, end: from.addingTimeInterval(300)))
  }
  try await builder.addSamples(samples)
  try await builder.addMetadata([HKMetadataKeyIndoorWorkout: indoor])
  try await builder.endCollection(at: start.addingTimeInterval(Double(minutes) * 60))
  guard try await builder.finishWorkout() != nil else { throw SeedError.notSaved }
}

private enum SeedError: Error {
  case notSaved
}

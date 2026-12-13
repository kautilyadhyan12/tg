import CoreLocation
import CoreMotion
import ExpoModulesCore

// The phone's motion during a run on an iPhone (ROADMAP Stage 5 41c; Android's is in android/, 37i, 37p, 37q-ii-a): the same
// functions under the same name, handing over the same things, so the app's own code decides on both phones alike: whether
// the person moves (src/screens/running/autoPause.ts), the way the phone points (compassHeading.ts), and the steps of an
// indoor run (indoorSteps.ts). The sums are in ShakeSeconds.swift, CompassMatrix.swift and StepQueue.swift, which the Mac
// checks by themselves (check/ios/main.swift). Read while the app runs: with the screen locked, 41d's.

/// Apple's advice is one motion manager for the whole app: the shake and the compass share it.
private let motionManager = CMMotionManager()

public class RunMotionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RunMotion")

    /// Start reading the accelerometer: false on a phone with none (Apple's simulator). Started twice, it is one reading.
    Function("start") { () -> Bool in Shake.shared.start() }

    /// Stop reading it, and forget what was not taken.
    Function("stop") { Shake.shared.stop() }

    /// The seconds finished since the last take, oldest first: { at, sd, n }.
    Function("take") { () -> [[String: Any]] in Shake.shared.take() }

    Events("heading")

    /// Start reading the compass while a run's map is on screen: false on a phone with none. Each reading is sent as
    /// "heading": { r, rotation, declination, accuracy, status }, as Android sends it.
    Function("compassStart") { () -> Bool in
      Compass.shared.start { [weak self] said in self?.sendEvent("heading", said) }
    }

    /// Stop reading the compass.
    Function("compassStop") { Compass.shared.stop() }

    /// Android works out true north from the place handed here; an iPhone works it out itself (Compass, CLHeading).
    Function("compassPlace") { (_: Double, _: Double) in }

    /// Whether the phone counts steps at all.
    Function("stepsCan") { () -> Bool in CMPedometer.isStepCountingAvailable() }

    /// Ask for Motion & Fitness before an indoor run (Android asks for Physical activity in the app's own code): "ok";
    /// "settings" where the person said no, or may not change it, so only Settings can turn it on; "none" on a phone that
    /// counts no steps. The iPhone asks once, the first time.
    AsyncFunction("stepsAsk") { (promise: Promise) in
      Steps.shared.ask { answer in promise.resolve(answer) }
    }

    /// Start reading the steps for an indoor run: "ok"; "denied" where Motion & Fitness is not allowed; "none" on a phone
    /// that counts no steps. Started twice, it is one reading.
    Function("stepsStart") { () -> String in Steps.shared.start() }

    /// Stop reading them, and forget what was not taken.
    Function("stepsStop") { Steps.shared.stop() }

    /// The readings since the last take, oldest first: { at, steps }.
    Function("stepsTake") { () -> [[String: Any]] in Steps.shared.take() }

    /// Whether the readings are up to now (41d): false from the moment the app slept (the screen locked, or the app closed)
    /// until the steps of that time are in the next take, so the app decides nothing from a gap that is only its sleep.
    Function("stepsSettled") { () -> Bool in Steps.shared.settled() }

    OnDestroy {
      Shake.shared.stop()
      Compass.shared.stop()
      Steps.shared.stop()
    }
  }
}

/// The time on the phone's clock (ms since 1970) of a reading Apple times in seconds since the phone was switched on
/// (CMLogItem.timestamp, on the same clock as ProcessInfo.systemUptime).
private func clockMs(ofUptime seconds: TimeInterval) -> Double {
  (Date().timeIntervalSince1970 - (ProcessInfo.processInfo.systemUptime - seconds)) * 1000
}

private func readingQueue(_ name: String) -> OperationQueue {
  let queue = OperationQueue()
  queue.name = name
  queue.maxConcurrentOperationCount = 1
  queue.qualityOfService = .utility
  return queue
}

/// The accelerometer, 25 readings a second, each second's shake kept for the app to take (37i's, on Android).
private final class Shake {
  static let shared = Shake()
  private let lock = NSLock()
  private var seconds = ShakeSeconds()
  private var reading = false

  func start() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if reading { return true }
    guard motionManager.isAccelerometerAvailable else { return false }
    motionManager.accelerometerUpdateInterval = 1.0 / 25
    motionManager.startAccelerometerUpdates(to: readingQueue("run-motion")) { [weak self] data, _ in
      guard let self, let data else { return }
      let at = clockMs(ofUptime: data.timestamp)
      self.lock.lock()
      defer { self.lock.unlock() }
      // A reading already on its way when the run stopped is no run's.
      guard self.reading else { return }
      self.seconds.add(atMs: at, x: data.acceleration.x, y: data.acceleration.y, z: data.acceleration.z)
    }
    reading = true
    return true
  }

  func stop() {
    lock.lock()
    defer { lock.unlock() }
    if reading { motionManager.stopAccelerometerUpdates() }
    reading = false
    seconds.clear()
  }

  func take() -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    return seconds.take().map { ["at": $0.at, "sd": $0.sd, "n": $0.n] }
  }
}

/// The compass for the beam on a run's map (37p's, on Android): about 20 readings a second while the map is on screen, as
/// Android's rotation matrix (CompassMatrix), and how far magnetic north lies from true north where the person is, from the
/// iPhone's own two headings. Nothing is kept.
private final class Compass: NSObject, CLLocationManagerDelegate {
  static let shared = Compass()
  /// Never handed over more often than this, however the readings come.
  private static let leastSeconds = 0.045
  private let lock = NSLock()
  private var send: (([String: Any]) -> Void)?
  private var reading = false
  private var lastAt = -Double.infinity
  private var declination = 0.0
  /// Made and let go on the main thread, where Core Location answers it.
  private var headings: CLLocationManager?

  func start(_ onReading: @escaping ([String: Any]) -> Void) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    send = onReading
    if reading { return true }
    guard motionManager.isDeviceMotionAvailable,
      CMMotionManager.availableAttitudeReferenceFrames().contains(.xMagneticNorthZVertical)
    else { return false }
    motionManager.deviceMotionUpdateInterval = 1.0 / 20
    // The magnetic frame, so the field it hands over is calibrated (an arbitrary frame reads none).
    motionManager.startDeviceMotionUpdates(using: .xMagneticNorthZVertical, to: readingQueue("run-compass")) { [weak self] motion, _ in
      if let self, let motion { self.read(motion) }
    }
    reading = true
    DispatchQueue.main.async { self.startHeadings() }
    return true
  }

  func stop() {
    lock.lock()
    if reading { motionManager.stopDeviceMotionUpdates() }
    reading = false
    send = nil
    lastAt = -Double.infinity
    lock.unlock()
    DispatchQueue.main.async { self.stopHeadings() }
  }

  private func read(_ motion: CMDeviceMotion) {
    let now = ProcessInfo.processInfo.systemUptime
    let gravity = motion.gravity
    let field = motion.magneticField
    lock.lock()
    // A reading already on its way when the map closed is nobody's.
    guard reading, let send, now - lastAt >= Compass.leastSeconds,
      let r = CompassMatrix.rotation(gravity: (gravity.x, gravity.y, gravity.z), field: (field.field.x, field.field.y, field.field.z))
    else {
      lock.unlock()
      return
    }
    lastAt = now
    let said: [String: Any] = [
      // The app runs upright on an iPhone, its natural way up.
      "r": r, "rotation": 0, "declination": declination,
      // No estimate of the error in degrees on an iPhone: the app reads the calibration instead.
      "accuracy": -1.0, "status": CompassMatrix.status(calibration: Int(field.accuracy.rawValue)),
    ]
    lock.unlock()
    send(said)
  }

  private func startHeadings() {
    guard headings == nil, CLLocationManager.headingAvailable() else { return }
    lock.lock()
    let on = reading
    lock.unlock()
    guard on else { return }
    let manager = CLLocationManager()
    manager.delegate = self
    // The gap to true north changes with the place, not the turn: a reading each few degrees is plenty.
    manager.headingFilter = 5
    manager.startUpdatingHeading()
    // Apple gives true north only to a manager that also reads where the phone is (CLHeading.trueHeading; round one's
    // H2): the place to within kilometres, from Wi-Fi and the phone network, is enough for it. A run's map has the
    // location already allowed; without it the beam keeps magnetic north.
    if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways {
      manager.desiredAccuracy = kCLLocationAccuracyThreeKilometers
      manager.distanceFilter = 1000
      manager.startUpdatingLocation()
    }
    headings = manager
  }

  private func stopHeadings() {
    lock.lock()
    let on = reading
    lock.unlock()
    // Started again before this ran: the map is back.
    guard !on else { return }
    headings?.stopUpdatingHeading()
    headings?.stopUpdatingLocation()
    headings?.delegate = nil
    headings = nil
  }

  func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
    guard let gap = CompassMatrix.declination(trueHeading: newHeading.trueHeading, magneticHeading: newHeading.magneticHeading) else { return }
    lock.lock()
    declination = gap
    lock.unlock()
  }

  /// Apple's own calibration screen is never put over the run.
  func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool { false }
}

/// The steps of an indoor run (37q-ii-a's, on Android). An iPhone's step count (CMPedometer) is asked for each second, from
/// the moment the run's steps were first read, kept on the phone until the run ends (StepStart), so its totals behave as
/// Android's counter's: the app opened again goes on from the same moment, and the steps taken while it was closed are in
/// the next one. Only a higher total reaches the app, as Android's counter hands one over only at a step (StepTotals). How
/// soon an iPhone's count catches up with a step is not known before a real iPhone. With the screen locked the iPhone stops
/// the app, or closes it; the steps it counted meanwhile are asked of its own count, mark by mark across the time asleep
/// (StepGaps, 41d), and the app is told they are not yet in (`settled`) until they are.
private final class Steps {
  static let shared = Steps()
  private static let lookEvery = DispatchTimeInterval.seconds(1)
  /// Room for the readings of a sleep as long as the longest run (StepGaps.mostReadings), and the ones around it, under
  /// the app's own limit of 10,000 a take (phoneStepsSchema).
  private static let mostWaiting = 9_500
  /// A sleep's marks asked of the iPhone this many at a time.
  private static let asksAtOnce = 200
  /// Kept on the phone only until the run ends: the moment counted from, and the last total kept from it and its time.
  private static let fromKey = "kwazo.runSteps.from"
  private static let lastKey = "kwazo.runSteps.last"
  private static let lastAtKey = "kwazo.runSteps.lastAt"
  private let pedometer = CMPedometer()
  private let lock = NSLock()
  private var waiting = StepQueue(most: Steps.mostWaiting)
  private var timer: DispatchSourceTimer?
  private var totals = StepTotals()
  private var gaps = StepGaps()
  /// A sleep's marks being asked of the iPhone: no other answer is taken meanwhile.
  private var filling = false
  /// When the last answer came (ms since 1970): long ago, the app has slept since.
  private var answeredAt = 0.0

  func ask(_ answer: @escaping (String) -> Void) {
    guard CMPedometer.isStepCountingAvailable() else { return answer("none") }
    switch CMPedometer.authorizationStatus() {
    case .authorized:
      answer("ok")
    case .denied, .restricted:
      answer("settings")
    default:
      // Not yet asked: the first look at the steps brings the iPhone's own question, and answers once it is answered.
      let now = Date()
      pedometer.queryPedometerData(from: now.addingTimeInterval(-60), to: now) { _, _ in
        answer(CMPedometer.authorizationStatus() == .authorized ? "ok" : "settings")
      }
    }
  }

  func start() -> String {
    lock.lock()
    defer { lock.unlock() }
    if timer != nil { return "ok" }
    guard CMPedometer.isStepCountingAvailable() else { return "none" }
    switch CMPedometer.authorizationStatus() {
    case .denied, .restricted:
      return "denied"
    default:
      break
    }
    let kept = UserDefaults.standard
    let keptFrom = kept.object(forKey: Steps.fromKey) as? Double
    let from = StepStart.from(kept: keptFrom, now: Date().timeIntervalSince1970)
    let floor = keptFrom == from ? kept.object(forKey: Steps.lastKey) as? Double : nil
    let floorAt = floor == nil ? nil : kept.object(forKey: Steps.lastAtKey) as? Double
    kept.set(from, forKey: Steps.fromKey)
    if floor == nil {
      kept.removeObject(forKey: Steps.lastKey)
      kept.removeObject(forKey: Steps.lastAtKey)
    }
    let start = Date(timeIntervalSince1970: from)
    let listener = totals.restart(floor: floor)
    // Opened again during the run (the iPhone closed the app while locked): the time it was away is filled from the last
    // reading kept, and the app is told the steps are not in until it is (round one, H1).
    let away = floor.flatMap { total in floorAt.map { StepReading(at: $0, steps: total) } }
    gaps.restart(from: away)
    filling = false
    answeredAt = away?.at ?? Date().timeIntervalSince1970 * 1000
    let look = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .utility))
    look.schedule(deadline: .now(), repeating: Steps.lookEvery)
    look.setEventHandler { [weak self] in self?.look(from: start, listener: listener) }
    look.resume()
    timer = look
    return "ok"
  }

  func stop() {
    lock.lock()
    defer { lock.unlock() }
    timer?.cancel()
    timer = nil
    _ = totals.restart()
    gaps.restart()
    filling = false
    waiting.clear()
    // The run has ended: its next Start counts from its own moment.
    UserDefaults.standard.removeObject(forKey: Steps.fromKey)
    UserDefaults.standard.removeObject(forKey: Steps.lastKey)
    UserDefaults.standard.removeObject(forKey: Steps.lastAtKey)
  }

  func take() -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    return waiting.take().map { ["at": $0.at, "steps": $0.steps] }
  }

  /// Whether the readings are up to now: nothing being read, or an answer within the last few seconds and no sleep being
  /// filled.
  func settled() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if timer == nil { return true }
    return !filling && Date().timeIntervalSince1970 * 1000 - answeredAt <= StepGaps.asleepAfterMs
  }

  private func look(from start: Date, listener: Int) {
    lock.lock()
    let busy = filling
    lock.unlock()
    if busy { return }
    pedometer.queryPedometerData(from: start, to: Date()) { [weak self] data, error in
      guard let self else { return }
      self.lock.lock()
      guard listener == self.totals.listener, !self.filling else {
        self.lock.unlock()
        return
      }
      // An answer that failed is still an answer: the app is awake, and a phone that will not count is not waited for.
      self.answeredAt = Date().timeIntervalSince1970 * 1000
      guard let data, error == nil else {
        self.lock.unlock()
        return
      }
      let total = data.numberOfSteps.doubleValue
      let at = data.endDate.timeIntervalSince1970 * 1000
      switch self.gaps.answer(at: at, total: total) {
      case .readings(let readings):
        self.hand(readings, listener: listener)
        self.lock.unlock()
      case .slept(let sleep):
        self.filling = true
        self.lock.unlock()
        let asked = Asked(count: sleep.marks.count)
        self.fill(sleep, asked: asked, fromMark: 0, start: start, listener: listener)
      }
    }
  }

  /// A sleep's marks asked of the iPhone, `asksAtOnce` at a time, then its readings handed over together.
  private func fill(_ sleep: StepSleep, asked: Asked, fromMark first: Int, start: Date, listener: Int) {
    let end = min(sleep.marks.count, first + Steps.asksAtOnce)
    guard first < end else {
      let readings = StepGaps.filled(sleep, totals: asked.totals())
      lock.lock()
      defer { lock.unlock() }
      // A fill of a run stopped since is no one's: Stop and the next Start each set `filling` themselves, and a new
      // Start's own fill may be going (the re-check's L5).
      guard listener == totals.listener else { return }
      filling = false
      hand(readings, listener: listener)
      answeredAt = Date().timeIntervalSince1970 * 1000
      return
    }
    let group = DispatchGroup()
    for i in first..<end {
      group.enter()
      let mark = Date(timeIntervalSince1970: sleep.marks[i] / 1000)
      pedometer.queryPedometerData(from: start, to: mark) { data, error in
        if error == nil, let data { asked.set(i, data.numberOfSteps.doubleValue) }
        group.leave()
      }
    }
    group.notify(queue: DispatchQueue.global(qos: .utility)) { [weak self] in
      self?.fill(sleep, asked: asked, fromMark: end, start: start, listener: listener)
    }
  }

  /// Readings handed to the app: only those StepTotals keeps, and the last kept, with its time, kept on the phone until
  /// the run ends. Called with `lock` held.
  private func hand(_ readings: [StepReading], listener: Int) {
    var last: StepReading?
    for reading in readings where totals.keep(at: reading.at, total: reading.steps, asked: listener) {
      waiting.add(at: reading.at, steps: reading.steps)
      last = reading
    }
    if let last {
      UserDefaults.standard.set(last.steps, forKey: Steps.lastKey)
      UserDefaults.standard.set(last.at, forKey: Steps.lastAtKey)
    }
  }
}

/// The iPhone's totals at a sleep's marks, as they come back, each on its own time.
private final class Asked {
  private let lock = NSLock()
  private var answers: [Double?]

  init(count: Int) {
    answers = Array(repeating: nil, count: count)
  }

  func set(_ i: Int, _ total: Double) {
    lock.lock()
    defer { lock.unlock() }
    answers[i] = total
  }

  func totals() -> [Double?] {
    lock.lock()
    defer { lock.unlock() }
    return answers
  }
}

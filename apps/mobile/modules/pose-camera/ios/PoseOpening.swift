import CoreMotion
import CoreVideo
import Foundation
import MediaPipeTasksVision
import QuartzCore
import UIKit
import VideoToolbox

// One opening of the camera and the model, from Start (or the screen's coming back) to its end (ROADMAP Stage 5 41g; Android's
// Session in PoseCameraView.kt, 53a to 53i). Pictures come from a source (CameraSource.swift), are copied and handed to the
// model while it can take them (Handover.swift), and each answer goes to the screen with the very picture it was read from,
// the phone's gravity at that moment, how the screen is turned and how far the phone turned since the answer before: the
// numbers Android's module sends (PhoneAxes.swift). Nothing is kept: each answer goes to the screen and is gone. Anything
// that stops the camera or the model is said once, and the screen turns the set into one counted by hand.

/// The camera may give no picture for this long, while the app is in front, before it is taken as stopped.
private let quietSeconds = 5.0
/// A gravity reading older than this says nothing about now.
private let gravityStaleSeconds = 1.0
/// The motion readings' rate: Android's game rate, about every 20 ms.
private let motionEvery = 0.02
/// Pictures out with the model at once, as its live mode keeps them: one being read and one waiting (53f).
private let outMost = 2
/// A picture out this long with no answer is taken as lost (53f).
private let lostMs: Int64 = 500
/// The pictures out kept to show with their answers: twice what the model holds at once.
private let keptOut = outMost * 2
/// The body's 33 points.
let posePoints = 33

/// One answer, as the screen takes it: the event the app's code reads, the picture the model read, ready to show, the points
/// to draw (x, y, seen and in the picture, for each point; none with nobody), the picture's shape, and the source's own frame
/// number where it has one (a clip's, for the trial).
struct PoseAnswer {
  let event: [String: Any]
  let picture: CGImage?
  let drawn: [Float]?
  let aspect: CGFloat
  let frame: Int?
}

final class PoseOpening: PoseListener {
  private let source: PictureSource
  private let way: ScreenWay
  private let answered: (PoseAnswer) -> Void
  private let problem: (String) -> Void
  /// The camera's pictures arrive here, one at a time.
  private let worker = DispatchQueue(label: "kwazo.pose-camera.worker", qos: .userInitiated)
  private let motion = CMMotionManager()
  private let motionQueue: OperationQueue = {
    let q = OperationQueue()
    q.maxConcurrentOperationCount = 1
    q.qualityOfService = .userInitiated
    return q
  }()
  private let lock = NSLock()
  private var landmarker: PoseLandmarker?
  /// The model this opening took, once it has it: given to it and let go under `lock`, so a model that comes as the opening
  /// closes is never left open.
  private var made: Made?
  private var closed = false
  private var failed = false
  private var begun = false
  private var gravity: [Double]?
  private var gravityAt = 0.0
  private let spin = Spin()
  private var lastPicture = CACurrentMediaTime()
  private var lastTime: Int64 = 0
  private let handover: Handover
  /// The pictures out with the model, by the time they were handed over with: shown once answered.
  private var out: [Int64: (CVPixelBuffer, Int?)] = [:]
  /// The copies' memory, made once and used again (the worker's alone).
  private var pool: CVPixelBufferPool?
  private var poolSize = (width: 0, height: 0)
  private var watch: Timer?

  init?(source: PictureSource, way: ScreenWay, answered: @escaping (PoseAnswer) -> Void, problem: @escaping (String) -> Void) {
    guard let handover = Handover(most: outMost, lostMs: lostMs) else { return nil }
    self.source = source
    self.way = way
    self.answered = answered
    self.problem = problem
    self.handover = handover
  }

  /// On the screen's queue.
  func open() {
    // Gravity and the phone's turning, read together. An iPhone with none (Apple's simulator) says none, and nothing is
    // decided from it (53c).
    if motion.isDeviceMotionAvailable {
      motion.deviceMotionUpdateInterval = motionEvery
      motion.startDeviceMotionUpdates(to: motionQueue) { [weak self] reading, _ in
        guard let self, let reading else { return }
        let now = CACurrentMediaTime()
        let g = PhoneAxes.androidGravity(x: reading.gravity.x, y: reading.gravity.y, z: reading.gravity.z)
        self.lock.lock()
        self.gravity = g
        // When it came, on the clock the answers are judged by.
        self.gravityAt = now
        self.lock.unlock()
        let r = reading.rotationRate
        self.spin.reading(x: r.x, y: r.y, z: r.z, at: reading.timestamp, seenAt: now)
      }
    }
    // The camera starts at once, beside the model (53i): its pictures before the model is ready are let go unread.
    source.start(
      on: worker,
      way: way,
      picture: { [weak self] buffer, frame in self?.picture(buffer, frame: frame) },
      begun: { [weak self] in self?.started() },
      failed: { [weak self] in self?.fail("camera") })
    let models = PoseModels.ahead()
    PoseModels.maker.async { [weak self] in
      let mine: Made
      do {
        mine = try models.take()
      } catch {
        self?.fail("model")
        return
      }
      guard let self else {
        models.unused(mine)
        return
      }
      self.lock.lock()
      let kept = !self.closed
      if kept {
        mine.to = self
        self.made = mine
        self.landmarker = mine.landmarker
      }
      self.lock.unlock()
      if !kept { models.unused(mine) }
    }
    let watch = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.look() }
    RunLoop.main.add(watch, forMode: .common)
    self.watch = watch
  }

  private func started() {
    lock.lock()
    begun = true
    lastPicture = CACurrentMediaTime()
    lock.unlock()
  }

  /// Once a second on the screen's queue: a camera gone quiet while the app is in front has stopped.
  private func look() {
    let inFront = UIApplication.shared.applicationState == .active
    let now = CACurrentMediaTime()
    lock.lock()
    if closed {
      lock.unlock()
      return
    }
    var quiet = false
    if !inFront || !begun {
      lastPicture = now
    } else if now - lastPicture > quietSeconds {
      quiet = true
    }
    lock.unlock()
    if quiet { fail("camera") }
  }

  /// The model's clock: the iPhone's own, in milliseconds, which never goes back and stands still while it sleeps.
  private static func nowMs() -> Int64 { Int64(CACurrentMediaTime() * 1000) }

  /// One picture, on the worker: copied and handed to the model, unless it already has one being read and one waiting
  /// (`Handover`, 53f): the library would throw that waiting one away, so it is not copied for nothing. The copies' memory
  /// is made once and used again.
  private func picture(_ buffer: CVPixelBuffer, frame: Int?) {
    lock.lock()
    lastPicture = CACurrentMediaTime()
    let model = (closed || failed) ? nil : landmarker
    lock.unlock()
    guard let model else { return }
    let now = PoseOpening.nowMs()
    guard handover.mayHand(now) else { return }
    // A picture that cannot be copied is the model's stop, said, and the set counted by hand; never a black screen that
    // counts nothing, as Android's `picture` says any failure.
    guard let copy = copied(buffer) else {
      fail("model")
      return
    }
    let time = max(now, lastTime + 1)
    lastTime = time
    lock.lock()
    out[time] = (copy, frame)
    // The newest few pictures out are kept, twice what the model holds: an answer that comes late still finds its picture,
    // and a model that stops answering keeps no pile of them.
    while out.count > keptOut, let oldest = out.keys.min() { out[oldest] = nil }
    lock.unlock()
    // Told before the model is given it: its answer may come first.
    handover.handed(time)
    do {
      try model.detectAsync(image: MPImage(pixelBuffer: copy), timestampInMilliseconds: Int(time))
    } catch {
      lock.lock()
      out[time] = nil
      lock.unlock()
      fail("model")
    }
  }

  /// The picture in memory of this opening's own, so the camera has its own back at once.
  private func copied(_ buffer: CVPixelBuffer) -> CVPixelBuffer? {
    let width = CVPixelBufferGetWidth(buffer)
    let height = CVPixelBufferGetHeight(buffer)
    guard CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_32BGRA, width > 0, height > 0 else { return nil }
    if pool == nil || poolSize.width != width || poolSize.height != height {
      let attributes: [String: Any] = [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: width,
        kCVPixelBufferHeightKey as String: height,
        kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
      ]
      var made: CVPixelBufferPool?
      CVPixelBufferPoolCreate(nil, nil, attributes as CFDictionary, &made)
      pool = made
      poolSize = (width: width, height: height)
    }
    guard let pool else { return nil }
    var copy: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &copy) == kCVReturnSuccess, let copy else { return nil }
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    CVPixelBufferLockBaseAddress(copy, [])
    defer {
      CVPixelBufferUnlockBaseAddress(copy, [])
      CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
    }
    guard let from = CVPixelBufferGetBaseAddress(buffer), let to = CVPixelBufferGetBaseAddress(copy) else { return nil }
    let fromRow = CVPixelBufferGetBytesPerRow(buffer)
    let toRow = CVPixelBufferGetBytesPerRow(copy)
    let row = min(fromRow, toRow, width * 4)
    for y in 0..<height {
      memcpy(to.advanced(by: y * toRow), from.advanced(by: y * fromRow), row)
    }
    return copy
  }

  /// One answer, on the model's own queue: to the screen with the picture it read, and gone.
  func answer(_ result: PoseLandmarkerResult?, at time: Int, failed broke: Bool) {
    let at = Int64(time)
    handover.answered(at, at: PoseOpening.nowMs())
    if broke {
      fail("model")
      return
    }
    lock.lock()
    if closed {
      lock.unlock()
      return
    }
    let read = out[at]
    // It and every earlier picture are no longer out.
    out = out.filter { $0.key > at }
    let g = CACurrentMediaTime() - gravityAt <= gravityStaleSeconds ? gravity : nil
    lock.unlock()
    let width = read.map { CVPixelBufferGetWidth($0.0) } ?? 0
    let height = read.map { CVPixelBufferGetHeight($0.0) } ?? 0
    var picture: CGImage?
    if let buffer = read?.0 { VTCreateCGImageFromCVPixelBuffer(buffer, options: nil, imageOut: &picture) }
    var people: [[String: Any]] = []
    var drawn: [Float]?
    if let points = result?.landmarks.first, points.count == posePoints {
      var flat = [Double](repeating: 0, count: posePoints * 5)
      var marks = [Float](repeating: 0, count: posePoints * 4)
      for (k, p) in points.enumerated() {
        let seen = p.visibility?.floatValue ?? 0
        let inside = p.presence?.floatValue ?? 0
        marks[k * 4] = p.x
        marks[k * 4 + 1] = p.y
        marks[k * 4 + 2] = seen
        marks[k * 4 + 3] = inside
        flat[k * 5] = Double(p.x)
        flat[k * 5 + 1] = Double(p.y)
        flat[k * 5 + 2] = Double(p.z)
        flat[k * 5 + 3] = Double(seen)
        flat[k * 5 + 4] = Double(inside)
      }
      var flatWorld: [Double] = []
      if let world = result?.worldLandmarks.first, world.count == posePoints {
        flatWorld = [Double](repeating: 0, count: posePoints * 3)
        for (k, p) in world.enumerated() {
          flatWorld[k * 3] = Double(p.x)
          flatWorld[k * 3 + 1] = Double(p.y)
          flatWorld[k * 3 + 2] = Double(p.z)
        }
      }
      drawn = marks
      people.append(["points": flat, "world": flatWorld])
    }
    let event: [String: Any] = [
      // The iPhone's own clock (never back, and running on across a pause): the screen counts the set's time from its
      // first picture.
      "t": Double(time),
      "width": Double(width),
      "height": Double(height),
      "gravity": g ?? [Double](),
      "turn": Double(PhoneAxes.turn(of: way)),
      "spin": spin.since(now: CACurrentMediaTime()) ?? [Double](),
      "people": people,
    ]
    let answer = PoseAnswer(
      event: event,
      picture: picture,
      drawn: drawn,
      aspect: height > 0 ? CGFloat(width) / CGFloat(height) : 0,
      frame: read?.1)
    DispatchQueue.main.async { [weak self] in
      guard let self, !self.isClosed else { return }
      self.answered(answer)
    }
  }

  private var isClosed: Bool {
    lock.lock()
    defer { lock.unlock() }
    return closed
  }

  private func fail(_ reason: String) {
    lock.lock()
    if closed || failed {
      lock.unlock()
      return
    }
    failed = true
    lock.unlock()
    NSLog("PoseCamera: the %@ stopped", reason)
    DispatchQueue.main.async { [weak self] in
      guard let self, !self.isClosed else { return }
      self.problem(reason)
    }
  }

  /// On the screen's queue. No answer of its model comes here any more. The model is let go on the worker, after any
  /// picture it is being handed, and the next one made ahead (53i), unless the app is in the background.
  func close() {
    lock.lock()
    if closed {
      lock.unlock()
      return
    }
    closed = true
    let mine = made
    out = [:]
    lock.unlock()
    watch?.invalidate()
    watch = nil
    source.stop()
    if motion.isDeviceMotionActive { motion.stopDeviceMotionUpdates() }
    mine?.to = nil
    let shown = UIApplication.shared.applicationState != .background
    worker.async { [weak self] in
      self?.lock.lock()
      self?.landmarker = nil
      self?.lock.unlock()
      guard let mine else { return }
      mine.release()
      PoseModels.maker.async { PoseModels.ahead().closed(mine, shown: shown) }
    }
  }
}

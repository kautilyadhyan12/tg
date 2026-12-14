import Foundation
import MediaPipeTasksVision
import UIKit

// The pose models for the whole app (ROADMAP Stage 5 41g; Android's PoseModels, 53i): the next one made ahead while the
// person rests (Ahead.swift), so a set or a Resume starts on a model already built, and each opening still on a model of its
// own. Made on one queue of their own, never the screen's or the camera's. The model file is the one the build put in the
// app (PoseCamera.podspec, checked by its SHA-256 there), read at each build of a model. The one kept ready is let go when
// the app goes to the background or the iPhone says it is short of memory.

/// The model the phone runs: Google's full pose model, as on Android.
let poseModelName = "pose_landmarker_full"
/// The model's own sureness settings, as every kept body-points file was measured with (phoneRun.ts SETTINGS).
let poseSure: Float = 0.5

/// Where a model's answers go: the camera opening using it, and nowhere while it waits to be used.
protocol PoseListener: AnyObject {
  func answer(_ result: PoseLandmarkerResult?, at time: Int, failed: Bool)
}

/// One model, and the opening its answers go to. The library holds its listener weakly: the model is held by whoever holds
/// this.
final class Made: NSObject, PoseLandmarkerLiveStreamDelegate {
  private let lock = NSLock()
  private weak var listener: PoseListener?
  private var model: PoseLandmarker?

  var to: PoseListener? {
    get {
      lock.lock()
      defer { lock.unlock() }
      return listener
    }
    set {
      lock.lock()
      defer { lock.unlock() }
      listener = newValue
    }
  }

  var landmarker: PoseLandmarker? {
    lock.lock()
    defer { lock.unlock() }
    return model
  }

  fileprivate func hold(_ landmarker: PoseLandmarker) {
    lock.lock()
    defer { lock.unlock() }
    model = landmarker
  }

  /// The model is let go; an answer still on its way goes nowhere.
  func release() {
    lock.lock()
    defer { lock.unlock() }
    model = nil
    listener = nil
  }

  func poseLandmarker(
    _ poseLandmarker: PoseLandmarker,
    didFinishDetection result: PoseLandmarkerResult?,
    timestampInMilliseconds: Int,
    error: Error?
  ) {
    to?.answer(result, at: timestampInMilliseconds, failed: error != nil)
  }
}

enum PoseModels {
  struct Missing: Error {}

  static let maker = DispatchQueue(label: "kwazo.pose-camera.models", qos: .userInitiated)
  private static let lock = NSLock()
  private static var made: Ahead<Made>?
  private static var heard: [NSObjectProtocol] = []

  static func ahead() -> Ahead<Made> {
    lock.lock()
    defer { lock.unlock() }
    if let made { return made }
    let ahead = Ahead<Made>(make: build, close: { $0.release() })
    let center = NotificationCenter.default
    for name in [UIApplication.didEnterBackgroundNotification, UIApplication.didReceiveMemoryWarningNotification] {
      heard.append(center.addObserver(forName: name, object: nil, queue: nil) { _ in maker.async { ahead.drop() } })
    }
    made = ahead
    return ahead
  }

  /// The model file in the app, as the build put it there.
  static func modelPath() -> String? {
    Bundle.main.path(forResource: poseModelName, ofType: "task")
      ?? Bundle(for: Made.self).path(forResource: poseModelName, ofType: "task")
  }

  /// The full model on the main chip, asked for one person, at the sureness every kept file was measured with, reading a
  /// live camera: the pick the phone proof counts with (phoneCounts.ts CHOSEN_RUN). Apple's system chooses its cores.
  private static func build() throws -> Made {
    guard let path = modelPath() else { throw Missing() }
    let options = PoseLandmarkerOptions()
    options.baseOptions.modelAssetPath = path
    options.baseOptions.delegate = .CPU
    options.runningMode = .liveStream
    options.numPoses = 1
    options.minPoseDetectionConfidence = poseSure
    options.minPosePresenceConfidence = poseSure
    options.minTrackingConfidence = poseSure
    options.shouldOutputSegmentationMasks = false
    let made = Made()
    options.poseLandmarkerLiveStreamDelegate = made
    made.hold(try PoseLandmarker(options: options))
    return made
  }
}

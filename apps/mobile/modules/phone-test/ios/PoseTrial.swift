// The iPhone check's pose trial (ROADMAP Stage 5 41a): Google's pose library reads one clip in Apple's simulator, the
// way the laptop's points.py reads it (the clip's own frames in order, its own times, one person, the three limits at
// 0.5), and writes every frame's 33 points to a file the check compares with the laptop's
// (apps/mobile/test/poseTrial.test.ts). Started only with the launch argument -kwazoPoseTrial, in a build made with
// KWAZO_POSE_TRIAL=1 (PhoneTest.podspec), and only in Apple's simulator, so no build for a real iPhone can start it even
// if that setting were ever carried there. The clip and the model are put in the app's Documents by the check first.
import ExpoModulesCore
import UIKit
#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
import AVFoundation
import MediaPipeTasksVision
#endif

/// Started by Expo with the app (expo-module.config.json). In a build without the trial it does nothing.
public class PoseTrialAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    #if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
    if ProcessInfo.processInfo.arguments.contains(PoseTrial.argument) {
      DispatchQueue.global(qos: .userInitiated).async { PoseTrial.run() }
    }
    // 41h: Kd's proof videos, a picture at a time (PoseVideos.swift).
    if ProcessInfo.processInfo.arguments.contains(PoseVideos.argument) {
      DispatchQueue.global(qos: .userInitiated).async { PoseVideos.run() }
    }
    #endif
    return true
  }
}

#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
enum PoseTrial {
  static let argument = "-kwazoPoseTrial"
  static let library = "MediaPipeTasksVision 1.0.0"
  static let clipFile = "pose-trial.mp4"
  static let modelFile = "pose_landmarker_full.task"
  static let resultFile = "pose-trial.json"
  /// The laptop's (points.py MIN_CONFIDENCE) and the phone's own, SURE.
  static let sure: Float = 0.5

  struct Failed: Error, CustomStringConvertible {
    let description: String
  }

  /// Reads the clip and writes what it found, or why it could not, as one file: written whole or not at all.
  static func run() {
    guard let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
    var result: [String: Any] = ["library": library]
    do {
      result["frames"] = try read(clip: folder.appendingPathComponent(clipFile), model: folder.appendingPathComponent(modelFile))
    } catch {
      result["error"] = String(describing: error)
    }
    guard let data = try? JSONSerialization.data(withJSONObject: result) else { return }
    try? data.write(to: folder.appendingPathComponent(resultFile), options: .atomic)
  }

  static func read(clip: URL, model: URL) throws -> [[String: Any]] {
    let options = PoseLandmarkerOptions()
    options.baseOptions.modelAssetPath = model.path
    options.runningMode = .video
    options.numPoses = 1
    options.minPoseDetectionConfidence = sure
    options.minPosePresenceConfidence = sure
    options.minTrackingConfidence = sure
    options.shouldOutputSegmentationMasks = false
    let landmarker = try PoseLandmarker(options: options)

    let asset = AVURLAsset(url: clip)
    guard let track = asset.tracks(withMediaType: .video).first else { throw Failed(description: "The clip has no video in it.") }
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(
      track: track,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    )
    output.alwaysCopiesSampleData = false
    reader.add(output)
    guard reader.startReading() else {
      throw Failed(description: "The clip cannot be read: \(String(describing: reader.error))")
    }

    var frames: [[String: Any]] = []
    var first: CMTime?
    while let sample = output.copyNextSampleBuffer() {
      guard CMSampleBufferGetImageBuffer(sample) != nil else { continue }
      let at = CMSampleBufferGetPresentationTimeStamp(sample)
      let start = first ?? at
      first = start
      // points.py: the time from the first frame to a tenth of a millisecond, whole milliseconds to the library.
      let ms = CMTimeGetSeconds(CMTimeSubtract(at, start)) * 1000
      let t = (ms * 10).rounded() / 10
      let image = try MPImage(sampleBuffer: sample)
      let began = CACurrentMediaTime()
      let found = try landmarker.detect(videoFrame: image, timestampInMilliseconds: Int(t))
      let took = (CACurrentMediaTime() - began) * 1000
      let people: [[[Double]]] = found.landmarks.map { person in
        person.map { point in
          [Double(point.x), Double(point.y), Double(point.z), point.visibility?.doubleValue ?? -1, point.presence?.doubleValue ?? -1]
        }
      }
      frames.append(["t": t, "ms": (took * 10).rounded() / 10, "people": people])
    }
    if reader.status == .failed {
      throw Failed(description: "The clip stopped part way: \(String(describing: reader.error))")
    }
    return frames
  }
}
#endif

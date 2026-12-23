#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
// The iPhone check's camera trial (ROADMAP Stage 5 41g), in its own build alone (PoseCamera.podspec, KWAZO_POSE_TRIAL), and
// only in Apple's simulator, so no build for a real iPhone can start it. Started with the launch argument -kwazoCameraTrial:
// the camera screen's own view, over the app, reads the clip the check put in the app's Documents (ClipSource.swift) through
// everything a real camera's pictures go through, and every answer the screen is handed is written to a file, with the
// clip's frame it was read from, the library's version and the model the build put in the app. The check compares the
// points with the laptop's reading of the same clip (apps/mobile/test/iphonePoseCamera.test.ts) and pictures the screen
// while it still shows the clip, with the body drawn over it.
import CryptoKit
import Foundation
import UIKit

enum CameraTrial {
  static let argument = "-kwazoCameraTrial"
  static let library = "MediaPipeTasksVision 1.0.0"
  static let resultFile = "camera-trial.json"
  /// Answers enough to see the clip through more than once.
  static let wanted = 60
  static let mostSeconds = 90.0

  private static var window: UIWindow?
  private static var opening: PoseOpening?
  private static var answers: [[String: Any]] = []
  private static var written = false

  static func startIfAsked() {
    guard ProcessInfo.processInfo.arguments.contains(argument) else { return }
    // Once the app's own screen is up.
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { run() }
  }

  private static func run() {
    guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else {
      finish(error: "No screen to show the camera on.")
      return
    }
    guard let clip = ClipSource.inDocuments() else {
      finish(error: "No clip in the app's Documents (\(ClipSource.file)).")
      return
    }
    let window = UIWindow(windowScene: scene)
    window.windowLevel = .alert + 1
    let host = UIViewController()
    host.view.backgroundColor = .black
    window.rootViewController = host
    let screen = PoseCameraScreen(frame: host.view.bounds)
    screen.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    screen.setDrawing(drawing)
    host.view.addSubview(screen)
    window.isHidden = false
    CameraTrial.window = window
    let made = PoseOpening(
      source: clip,
      way: .upright,
      answered: { answer in
        screen.show(answer)
        guard !written else { return }
        var event = answer.event
        event["frame"] = answer.frame ?? -1
        answers.append(event)
        if answers.count >= wanted { finish(error: nil) }
      },
      problem: { reason in finish(error: "The \(reason) stopped.") })
    guard let made else {
      finish(error: "The camera could not be opened.")
      return
    }
    opening = made
    made.open()
    DispatchQueue.main.asyncAfter(deadline: .now() + mostSeconds) {
      if !written { finish(error: "Only \(answers.count) answers in \(Int(mostSeconds)) s.") }
    }
  }

  /// What was read, or why it could not be, as one file: written whole or not at all. The screen goes on showing the clip
  /// for the check's picture.
  private static func finish(error: String?) {
    guard !written else { return }
    written = true
    var result: [String: Any] = ["library": library, "model": model(), "answers": answers]
    if let error { result["error"] = error }
    guard
      let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
      let data = try? JSONSerialization.data(withJSONObject: result)
    else { return }
    try? data.write(to: folder.appendingPathComponent(resultFile), options: .atomic)
  }

  /// The model the build put in the app: its size and SHA-256.
  private static func model() -> [String: Any] {
    guard let path = PoseModels.modelPath(), let data = FileManager.default.contents(atPath: path) else { return [:] }
    let sha256 = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    return ["file": (path as NSString).lastPathComponent, "bytes": data.count, "sha256": sha256]
  }

  /// The app's own drawing (CameraSet.tsx's BODY_DRAWING: skeleton.ts's rules and its tag, the look's colours, each colour
  /// as React Native hands it over), for the check's picture. Held to the app's by iphonePoseCamera.test.ts.
  static let drawing = Drawing(
    lines: [15, 13, 13, 11, 11, 12, 12, 14, 14, 16, 11, 23, 12, 24, 23, 24, 23, 25, 25, 27, 24, 26, 26, 28],
    joints: [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28],
    nose: 0,
    sure: 0.5,
    room: 0.06,
    words: "TRACKING YOU",
    font: "Inter_700Bold",
    wordsSize: 12,
    wordsLine: 24,
    wordsSpacing: 1.4,
    wordsGrowth: 1.3,
    line: 0xFFFF_FDF5,
    glow: 0x73FF_D66B,
    halo: 0x29FF_B347,
    joint: 0x8C0A_0908,
    gold: 0xFFFF_D66B,
    box: 0xFF3D_F58C,
    boxEdge: 0x9900_0000,
    onBox: 0xFF06_250F,
    tagTop: 0,
    tagLeft: 66)
}
#endif

import ExpoModulesCore
import UIKit

// The camera screen on an iPhone (ROADMAP Stage 5 41g; Android's PoseCameraModule.kt, 53a): one view, the selfie camera's
// picture with the pose model reading it. The app's own code (apps/mobile/src/camera) turns each answer into the movement
// engine's frame and decides everything; this side only reads. No picture and no body point is ever written or sent from
// here: each answer goes to the screen and is gone.
public class PoseCameraModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PoseCamera")

    View(PoseCameraView.self) {
      Events("onPose", "onProblem")

      /// The camera and the model run while true, and are let go while false (a rest, a paused set, the screen gone).
      Prop("active") { (view: PoseCameraView, active: Bool) in view.setActive(active) }

      /// How the body the model finds is drawn over its picture: the app's own rules, words and colours.
      Prop("drawing") { (view: PoseCameraView, drawing: BodyDrawing) in view.setDrawing(drawing) }
    }
  }
}

/// How the screen draws the body, as the app hands it over (src/camera/poseCameraNative.ts `BodyDrawing`).
struct BodyDrawing: Record {
  @Field var lines: [Int] = []
  @Field var joints: [Int] = []
  @Field var nose: Int = 0
  @Field var sure: Double = 0.5
  @Field var room: Double = 0.06
  @Field var words: String = ""
  @Field var font: String = ""
  @Field var wordsSize: Double = 11
  @Field var wordsLine: Double = 14
  @Field var wordsSpacing: Double = 0
  @Field var wordsGrowth: Double = 1
  @Field var line: Int = 0
  @Field var glow: Int = 0
  @Field var halo: Int = 0
  @Field var joint: Int = 0
  @Field var gold: Int = 0
  @Field var box: Int = 0
  @Field var boxEdge: Int = 0
  @Field var onBox: Int = 0
  @Field var tagTop: Double = 0
  @Field var tagLeft: Double = 0

  var plain: Drawing {
    Drawing(
      lines: lines, joints: joints, nose: nose, sure: sure, room: room, words: words, font: font, wordsSize: wordsSize,
      wordsLine: wordsLine, wordsSpacing: wordsSpacing, wordsGrowth: wordsGrowth, line: line, glow: glow, halo: halo,
      joint: joint, gold: gold, box: box, boxEdge: boxEdge, onBox: onBox, tagTop: tagTop, tagLeft: tagLeft)
  }
}

/// Started by Expo with the app (expo-module.config.json). In a build without the camera's trial it does nothing: the trial
/// is the iPhone check's own, in Apple's simulator alone (Trial/CameraTrial.swift).
public class PoseCameraTrialDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    #if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
    CameraTrial.startIfAsked()
    #endif
    return true
  }
}

import ExpoModulesCore
import UIKit

// The camera screen's camera on an iPhone (ROADMAP Stage 5 41g; Android's PoseCameraView.kt, 53a to 53i): the selfie camera's
// pictures with the pose model reading them, under the same name, taking the same things and sending the same answers, so the
// app's own code (src/camera) counts and checks the form on both phones alike. Each answer goes to the screen as `onPose`
// and is gone; anything that stops the camera or the model is said once as `onProblem` ("camera" or "model"), and the
// screen turns the set into one counted by hand. No picture and no body point is ever written, kept or sent from here.
final class PoseCameraView: ExpoView {
  let onPose = EventDispatcher()
  let onProblem = EventDispatcher()

  private let screen = PoseCameraScreen(frame: .zero)
  private var wanted = false
  private var opening: PoseOpening?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    addSubview(screen)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    screen.frame = bounds
  }

  func setDrawing(_ drawing: BodyDrawing) {
    screen.setDrawing(drawing.plain)
  }

  /// The camera and the model run while true, and are let go while false (a rest, a paused set).
  func setActive(_ active: Bool) {
    wanted = active
    if active && window != nil { start() } else if !active { stop() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    // Taken off the screen (Follow along, Count this set myself, End): the camera is let go before the view goes.
    if window == nil { stop() } else if wanted { start() }
  }

  private func start() {
    guard opening == nil else { return }
    let way = PoseCameraView.way(of: window?.windowScene?.interfaceOrientation ?? .portrait)
    let made = PoseOpening(
      source: PoseCameraView.source(),
      way: way,
      answered: { [weak self] answer in
        guard let self else { return }
        // The picture and the body read from it, drawn in the same frame.
        self.screen.show(answer)
        self.onPose(answer.event)
      },
      problem: { [weak self] reason in self?.onProblem(["reason": reason]) })
    guard let made else {
      onProblem(["reason": "camera"])
      return
    }
    opening = made
    made.open()
  }

  private func stop() {
    opening?.close()
    opening = nil
    screen.clear()
  }

  /// The selfie camera. In the iPhone check's own build, in Apple's simulator alone, a clip stands in for it when the check
  /// put one there (Trial/ClipSource.swift): the simulator has no camera.
  private static func source() -> PictureSource {
    #if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
    if let clip = ClipSource.inDocuments() { return clip }
    #endif
    return CameraSource()
  }

  /// The screen's way up, as the iPhone shows it.
  static func way(of orientation: UIInterfaceOrientation) -> ScreenWay {
    switch orientation {
    case .landscapeRight: return .topLeft
    case .portraitUpsideDown: return .upsideDown
    case .landscapeLeft: return .topRight
    default: return .upright
    }
  }
}

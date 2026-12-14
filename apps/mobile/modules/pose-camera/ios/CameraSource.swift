import AVFoundation
import Foundation

// Where the camera screen's pictures come from (ROADMAP Stage 5 41g): the iPhone's selfie camera, one stream, the model's,
// as Android's (53a). The picture is turned upright for the screen and never mirrored, as the proof videos were filmed, so the
// model's left is the person's own left (51b-ii); the screen mirrors it as it shows it. No faster than the model reads.

/// Something that hands the camera screen pictures, one at a time, on the queue it is given.
protocol PictureSource: AnyObject {
  /// Starts. Each picture goes to `picture` with the number of the source's own frame where it has one (a clip's); `begun`
  /// once the pictures can come; `failed` once if they never can.
  func start(
    on queue: DispatchQueue,
    way: ScreenWay,
    picture: @escaping (CVPixelBuffer, Int?) -> Void,
    begun: @escaping () -> Void,
    failed: @escaping () -> Void
  )
  /// Stops for good; no picture comes after.
  func stop()
}

/// The selfie camera.
final class CameraSource: NSObject, PictureSource, AVCaptureVideoDataOutputSampleBufferDelegate {
  private let session = AVCaptureSession()
  private let setUp = DispatchQueue(label: "kwazo.pose-camera.session", qos: .userInitiated)
  private let output = AVCaptureVideoDataOutput()
  private let lock = NSLock()
  private var picture: ((CVPixelBuffer, Int?) -> Void)?
  private var failed: (() -> Void)?
  private var stopped = false
  private var heard: [NSObjectProtocol] = []

  func start(
    on queue: DispatchQueue,
    way: ScreenWay,
    picture: @escaping (CVPixelBuffer, Int?) -> Void,
    begun: @escaping () -> Void,
    failed: @escaping () -> Void
  ) {
    lock.lock()
    self.picture = picture
    self.failed = failed
    lock.unlock()
    // The camera stopped by the system for a fault: said once, and the set is counted by hand.
    heard.append(
      NotificationCenter.default.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: nil) {
        [weak self] _ in self?.fail()
      })
    // Starting the camera waits for it, so never on the screen's queue.
    setUp.async { [weak self] in
      guard let self else { return }
      if self.open(queue: queue, way: way) {
        begun()
      } else {
        self.fail()
      }
    }
  }

  private func open(queue: DispatchQueue, way: ScreenWay) -> Bool {
    guard !isStopped, let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) else { return false }
    session.beginConfiguration()
    // The camera never touches the app's sound: the coach's voice and the person's music keep their own settings.
    session.automaticallyConfiguresApplicationAudioSession = false
    // The picture the model reads, upright, as 51b-ii ran it: 480 by 640.
    if session.canSetSessionPreset(.vga640x480) { session.sessionPreset = .vga640x480 }
    guard let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
      session.commitConfiguration()
      return false
    }
    session.addInput(input)
    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    // A picture that comes while the last is still with the screen's code is let go, never queued.
    output.alwaysDiscardsLateVideoFrames = true
    output.setSampleBufferDelegate(self, queue: queue)
    guard session.canAddOutput(output) else {
      session.commitConfiguration()
      return false
    }
    session.addOutput(output)
    if let connection = output.connection(with: .video) {
      if connection.isVideoOrientationSupported { connection.videoOrientation = CameraSource.orientation(of: way) }
      if connection.isVideoMirroringSupported {
        connection.automaticallyAdjustsVideoMirroring = false
        connection.isVideoMirrored = false
      }
    }
    session.commitConfiguration()
    // A steady speed no faster than the model reads (53a's runs): the camera's own work, and the phone's heat, with it. Set
    // once the camera's settings are in, from the speeds its picture then offers: Apple sets the speed back to the camera's
    // own when its picture, the session's preset or its input changes.
    if let fps = PhoneAxes.frames(offered: device.activeFormat.videoSupportedFrameRateRanges.map { (least: $0.minFrameRate, most: $0.maxFrameRate) }),
      (try? device.lockForConfiguration()) != nil
    {
      let each = CMTime(value: 1, timescale: CMTimeScale(fps))
      device.activeVideoMinFrameDuration = each
      device.activeVideoMaxFrameDuration = each
      device.unlockForConfiguration()
    }
    guard !isStopped else { return false }
    session.startRunning()
    return true
  }

  /// The camera's way up for each way the screen is shown: the picture upright for the screen.
  static func orientation(of way: ScreenWay) -> AVCaptureVideoOrientation {
    switch way {
    case .upright: return .portrait
    case .topLeft: return .landscapeRight
    case .upsideDown: return .portraitUpsideDown
    case .topRight: return .landscapeLeft
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    lock.lock()
    let to = stopped ? nil : picture
    lock.unlock()
    to?(buffer, nil)
  }

  private var isStopped: Bool {
    lock.lock()
    defer { lock.unlock() }
    return stopped
  }

  private func fail() {
    lock.lock()
    let to = stopped ? nil : failed
    failed = nil
    lock.unlock()
    to?()
  }

  func stop() {
    lock.lock()
    stopped = true
    picture = nil
    failed = nil
    lock.unlock()
    for observer in heard { NotificationCenter.default.removeObserver(observer) }
    heard = []
    // Let go of the camera after any starting still going, never waited for on the screen's queue.
    setUp.async { [session, output] in
      output.setSampleBufferDelegate(nil, queue: nil)
      if session.isRunning { session.stopRunning() }
      for input in session.inputs { session.removeInput(input) }
      for out in session.outputs { session.removeOutput(out) }
    }
  }
}

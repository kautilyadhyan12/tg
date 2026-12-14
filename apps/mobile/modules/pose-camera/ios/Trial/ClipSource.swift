#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
// A clip standing in for the selfie camera (ROADMAP Stage 5 41g), in the iPhone check's own build alone (PoseCamera.podspec,
// KWAZO_POSE_TRIAL), and only in Apple's simulator, which has no camera: so the camera screen's whole way from a picture to
// the screen (the copy, the hand-over, the model reading live, the answer, the body drawn over its picture) runs there as on
// an iPhone. The clip is the one the check and the walk put in the app's Documents, read at its own speed, again and again,
// each picture upright as the clip has it, with its frame's number. Nothing here is in an app built for an iPhone.
import AVFoundation
import Foundation

final class ClipSource: PictureSource {
  static let file = "camera-clip.mp4"

  /// The clip the check put in the app's Documents, if it put one there.
  static func inDocuments() -> ClipSource? {
    guard let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return nil }
    let clip = folder.appendingPathComponent(file)
    return FileManager.default.fileExists(atPath: clip.path) ? ClipSource(clip) : nil
  }

  private let clip: URL
  private let lock = NSLock()
  private var stopped = false
  // The worker's alone.
  private var timer: DispatchSourceTimer?
  private var reader: AVAssetReader?
  private var output: AVAssetReaderTrackOutput?
  private var frame = 0

  private init(_ clip: URL) {
    self.clip = clip
  }

  func start(
    on queue: DispatchQueue,
    way: ScreenWay,
    picture: @escaping (CVPixelBuffer, Int?) -> Void,
    begun: @escaping () -> Void,
    failed: @escaping () -> Void
  ) {
    queue.async { [weak self] in
      guard let self, !self.isStopped else { return }
      let asset = AVURLAsset(url: self.clip)
      guard let track = asset.tracks(withMediaType: .video).first, self.rewind() else {
        failed()
        return
      }
      let perSecond = track.nominalFrameRate > 0 ? Double(track.nominalFrameRate) : 15
      let timer = DispatchSource.makeTimerSource(queue: queue)
      timer.schedule(deadline: .now(), repeating: 1 / perSecond)
      timer.setEventHandler { [weak self] in
        guard let self, !self.isStopped else { return }
        guard let got = self.next() else {
          self.timer?.cancel()
          failed()
          return
        }
        picture(got.0, got.1)
      }
      self.timer = timer
      timer.resume()
      begun()
    }
  }

  /// The clip's next picture, from its start again at its end.
  private func next() -> (CVPixelBuffer, Int)? {
    for _ in 0..<2 {
      if let sample = output?.copyNextSampleBuffer() {
        guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
        let n = frame
        frame += 1
        return (buffer, n)
      }
      guard rewind() else { return nil }
    }
    return nil
  }

  private func rewind() -> Bool {
    reader?.cancelReading()
    let asset = AVURLAsset(url: clip)
    guard let track = asset.tracks(withMediaType: .video).first, let reader = try? AVAssetReader(asset: asset) else { return false }
    let output = AVAssetReaderTrackOutput(
      track: track,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    output.alwaysCopiesSampleData = false
    reader.add(output)
    guard reader.startReading() else { return false }
    self.reader = reader
    self.output = output
    frame = 0
    return true
  }

  private var isStopped: Bool {
    lock.lock()
    defer { lock.unlock() }
    return stopped
  }

  func stop() {
    lock.lock()
    stopped = true
    lock.unlock()
    timer?.cancel()
  }
}
#endif

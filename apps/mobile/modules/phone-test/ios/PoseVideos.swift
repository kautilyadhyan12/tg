// The iPhone's reading of Kd's proof videos (ROADMAP Stage 5 41h): the laptop's own pictures of each video, made by
// points.py on GitHub's Mac exactly as Android's phone test was handed them (PhoneTest.kt, laptopPictures), read by
// Google's pose library with Android's settings, and every frame's points and 3D points written as Android writes them
// (PhoneTest.kt, writeFrame). apps/mobile/scripts/iphoneVideos.mjs hands each video over and takes its file back;
// apps/mobile/test/iphoneVideos.ts judges it against Android's kept reading of the very same pictures.
//
// Started only with the launch argument -kwazoPoseVideos, in a build made with KWAZO_POSE_TRIAL=1 (PhoneTest.podspec),
// and only in Apple's simulator, as the pose trial is: no build for a real iPhone can start it. It reads and writes in
// the app's own Documents alone, and sends nothing anywhere.
//
// The hand-over, in Documents/pose-videos: the Mac writes a video's pictures in <n>/ (00000.png on), then <n>.plan.json,
// put in place whole; this side reads them and puts <n>.jsonl in place whole (or <n>.failed.json), then looks for n + 1.
// The Mac writes "done" when it has no more.
import Foundation
#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)
import CoreVideo
import ImageIO
import MediaPipeTasksVision
import QuartzCore

enum PoseVideos {
  static let argument = "-kwazoPoseVideos"
  static let folderName = "pose-videos"
  /** The model the trial reads, put in Documents by the check after it is checked by its size and SHA-256. */
  static let modelFile = PoseTrial.modelFile
  static let points = 33
  /** How often the next plan is looked for. */
  static let poll: TimeInterval = 0.05

  struct Failed: Error, CustomStringConvertible {
    let description: String
  }

  /** One frame the plan names: its number in the video, the laptop's time, and the whole milliseconds the model is given
   *  (Android's own: phoneRun.ts makePlan). */
  struct Frame {
    let i: Int
    let t: Double
    let ts: Int
  }

  static func run() {
    guard let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
    let folder = documents.appendingPathComponent(folderName)
    let model = documents.appendingPathComponent(modelFile)
    var n = 1
    while true {
      let plan = folder.appendingPathComponent("\(n).plan.json")
      if FileManager.default.fileExists(atPath: plan.path) {
        readOne(n: n, plan: plan, folder: folder, model: model)
        n += 1
        continue
      }
      if FileManager.default.fileExists(atPath: folder.appendingPathComponent("done").path) { return }
      Thread.sleep(forTimeInterval: poll)
    }
  }

  /** One video: its file put in place whole, or why it could not be read. */
  static func readOne(n: Int, plan: URL, folder: URL, model: URL) {
    var label = "unknown"
    let part = folder.appendingPathComponent("\(n).jsonl.part")
    do {
      let (named, frames) = try readPlan(plan)
      label = named
      try read(label: label, frames: frames, pictures: folder.appendingPathComponent("\(n)"), model: model, into: part)
      try FileManager.default.moveItem(at: part, to: folder.appendingPathComponent("\(n).jsonl"))
    } catch {
      try? FileManager.default.removeItem(at: part)
      let failed: [String: Any] = ["kind": "failed", "label": label, "reason": String(describing: error)]
      if let data = try? JSONSerialization.data(withJSONObject: failed) {
        try? data.write(to: folder.appendingPathComponent("\(n).failed.json"), options: .atomic)
      }
    }
  }

  static func readPlan(_ plan: URL) throws -> (String, [Frame]) {
    let json = try JSONSerialization.jsonObject(with: Data(contentsOf: plan))
    guard let object = json as? [String: Any], let label = object["label"] as? String, let list = object["frames"] as? [[Double]] else {
      throw Failed(description: "The plan is not a label and a list of frames.")
    }
    let frames = try list.map { f -> Frame in
      guard f.count == 3 else { throw Failed(description: "A frame of the plan is not three numbers.") }
      return Frame(i: Int(f[0]), t: f[1], ts: Int(f[2]))
    }
    if frames.isEmpty { throw Failed(description: "The plan names no frames.") }
    return (label, frames)
  }

  /** Android's settings (PhoneTest.kt options): the video's own frames in order, one person, the three limits at 0.5. */
  static func landmarker(model: URL) throws -> PoseLandmarker {
    let options = PoseLandmarkerOptions()
    options.baseOptions.modelAssetPath = model.path
    options.runningMode = .video
    options.numPoses = 1
    options.minPoseDetectionConfidence = PoseTrial.sure
    options.minPosePresenceConfidence = PoseTrial.sure
    options.minTrackingConfidence = PoseTrial.sure
    options.shouldOutputSegmentationMasks = false
    return try PoseLandmarker(options: options)
  }

  /** A picture as the laptop wrote it, its very pixels copied into the kind of picture the selfie camera gives the model
   *  (32-bit BGRA, as PoseCameraView.swift hands it over): never drawn through iOS's colour handling, which may change a
   *  pixel. Android's phone test reads the same PNG to the same pixels (BitmapFactory, ARGB_8888). cv2.imwrite writes
   *  8 bits a channel, blue-green-red turned to red-green-blue in the file, and no colour profile. */
  static func picture(_ url: URL) throws -> CVPixelBuffer {
    guard
      let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary),
      let data = image.dataProvider?.data,
      let bytes = CFDataGetBytePtr(data)
    else { throw Failed(description: "The picture \(url.lastPathComponent) cannot be read.") }
    let perPixel = image.bitsPerPixel / 8
    let alpha = image.alphaInfo
    guard image.bitsPerComponent == 8, perPixel == 3 || perPixel == 4,
          alpha == .none || alpha == .noneSkipLast || alpha == .last || alpha == .premultipliedLast,
          image.bitmapInfo.intersection(.byteOrderMask).rawValue == 0 || image.bitmapInfo.contains(.byteOrder32Big)
    else { throw Failed(description: "The picture \(url.lastPathComponent) is not 8-bit red, green and blue.") }
    let width = image.width
    let height = image.height
    let row = image.bytesPerRow
    var made: CVPixelBuffer?
    let attributes = [kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()] as CFDictionary
    guard CVPixelBufferCreate(kCFAllocatorDefault, width, height, kCVPixelFormatType_32BGRA, attributes, &made) == kCVReturnSuccess,
          let buffer = made
    else { throw Failed(description: "No picture could be made for \(url.lastPathComponent).") }
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let base = CVPixelBufferGetBaseAddress(buffer)?.assumingMemoryBound(to: UInt8.self) else {
      throw Failed(description: "No picture could be made for \(url.lastPathComponent).")
    }
    let outRow = CVPixelBufferGetBytesPerRow(buffer)
    for y in 0..<height {
      let from = bytes + y * row
      let to = base + y * outRow
      for x in 0..<width {
        let p = from + x * perPixel
        let q = to + x * 4
        q[0] = p[2]
        q[1] = p[1]
        q[2] = p[0]
        q[3] = 255
      }
    }
    return buffer
  }

  static func read(label: String, frames: [Frame], pictures: URL, model: URL, into part: URL) throws {
    let started = CACurrentMediaTime()
    let reader = try landmarker(model: model)
    let createMs = (CACurrentMediaTime() - started) * 1000
    FileManager.default.createFile(atPath: part.path, contents: nil)
    let out = try FileHandle(forWritingTo: part)
    defer { try? out.close() }
    var leftOut = 0
    for (k, frame) in frames.enumerated() {
      try autoreleasepool {
        let decodeStarted = CACurrentMediaTime()
        let image = try picture(pictures.appendingPathComponent(String(format: "%05d.png", k)))
        let decodeMs = (CACurrentMediaTime() - decodeStarted) * 1000
        if k == 0 {
          let width = CVPixelBufferGetWidth(image)
          let height = CVPixelBufferGetHeight(image)
          let header = "{\"kind\":\"iphone-run\",\"version\":1,\"label\":\(quoted(label)),\"library\":\(quoted(PoseTrial.library))," +
            "\"picture\":{\"width\":\(width),\"height\":\(height)},\"createMs\":\(number(createMs))}\n"
          try out.write(contentsOf: Data(header.utf8))
        }
        let detectStarted = CACurrentMediaTime()
        let found = try reader.detect(videoFrame: try MPImage(pixelBuffer: image), timestampInMilliseconds: frame.ts)
        let detectMs = (CACurrentMediaTime() - detectStarted) * 1000
        var people: [String] = []
        for (n, person) in found.landmarks.enumerated() {
          let world = n < found.worldLandmarks.count ? found.worldLandmarks[n] : nil
          if let written = try personLine(person, world) { people.append(written) } else { leftOut += 1 }
        }
        let line = "{\"i\":\(frame.i),\"t\":\(number(frame.t)),\"decodeMs\":\(number(decodeMs)),\"detectMs\":\(number(detectMs))," +
          "\"people\":[\(people.joined(separator: ","))]}\n"
        try out.write(contentsOf: Data(line.utf8))
      }
    }
    let end = "{\"kind\":\"end\",\"frames\":\(frames.count),\"leftOut\":\(leftOut),\"wallMs\":\(number((CACurrentMediaTime() - started) * 1000))}\n"
    try out.write(contentsOf: Data(end.utf8))
  }

  /** One person as Android's `person` writes it, or nil when a number is broken (Android leaves that person out). */
  static func personLine(_ points: [NormalizedLandmark], _ world: [Landmark]?) throws -> String? {
    if points.count != Self.points || (world != nil && world?.count != Self.points) { return nil }
    var flat: [String] = []
    for p in points {
      let numbers = try [p.x, p.y, p.z, sure(p.visibility, "visibility"), sure(p.presence, "presence")]
      if numbers.contains(where: { !$0.isFinite }) { return nil }
      flat.append("[\(numbers.map { number($0) }.joined(separator: ","))]")
    }
    var line = "{\"points\":[\(flat.joined(separator: ","))],\"world\":"
    if let world {
      var deep: [String] = []
      for p in world {
        let numbers = [p.x, p.y, p.z]
        if numbers.contains(where: { !$0.isFinite }) { return nil }
        deep.append("[\(numbers.map { number($0) }.joined(separator: ","))]")
      }
      line += "[\(deep.joined(separator: ","))]"
    } else {
      line += "null"
    }
    return line + "}"
  }

  /** Sureness as the model gives it, held to 0...1 as Android and points.py hold it; none stops the video. */
  static func sure(_ value: NSNumber?, _ what: String) throws -> Float {
    guard let value else { throw Failed(description: "The pose model gave no \(what) for a point.") }
    return min(1, max(0, value.floatValue))
  }

  /** A number as Kotlin's Float.toString gives it: the shortest that reads back as the same Float. */
  static func number(_ value: Float) -> String { "\(value)" }
  static func number(_ value: Double) -> String { "\((value * 10).rounded() / 10)" }

  static func quoted(_ text: String) -> String {
    let data = (try? JSONSerialization.data(withJSONObject: [text])) ?? Data("[\"\"]".utf8)
    let array = String(decoding: data, as: UTF8.self)
    return String(array.dropFirst().dropLast())
  }
}
#endif

import UIKit

// What the camera screen shows (ROADMAP Stage 5 41g; Android's PoseCameraView.kt and BodyOverlay, 53a): the selfie camera's
// pictures across the whole view, mirrored as every selfie camera shows a person, each the very picture the pose model has
// just read, with the body the model found drawn over it in the same moment, so the lines lie on the body (Kd at 53a's run:
// "the lines that track body is lagging").
//
// The iPhone keeps a still of an app as it leaves the screen, for its app switcher. So the moment the app stops being the
// one in front (Home, the app switcher, a call), the person's picture and the body over it are taken off and the view is
// black: the still the iPhone keeps shows nobody (the camera's security pass, H1, on Android). They come back with the
// next picture once the app is in front again. The person's own screenshots still work.

/// Where the picture is cut above and below to fill the screen (an iPhone on its side, 53q-i), this share of what is cut is cut from
/// above: somebody on the floor or a bench is low on the picture. Android's own (PoseCameraView.kt `CUT_ABOVE`, where it is measured).
private let cutAbove: CGFloat = 0.75

/// The picture as the screen shows it: as tall as the view, or as wide, whichever covers it, never stretched; centred across,
/// and what is cut above and below by `cutAbove`.
private func laid(_ view: CGSize, aspect: CGFloat) -> CGRect {
  let tall = max(view.width / aspect, view.height)
  let wide = tall * aspect
  return CGRect(x: (view.width - wide) / 2, y: (view.height - tall) * cutAbove, width: wide, height: tall)
}

/// How the screen draws the body, handed over once by the app (src/camera/skeleton.ts and CameraSet.tsx's `BODY_DRAWING`).
struct Drawing {
  var lines: [Int] = []
  var joints: [Int] = []
  var nose = 0
  var sure = 0.5
  var room = 0.06
  var words = ""
  var font = ""
  var wordsSize = 11.0
  var wordsLine = 14.0
  var wordsSpacing = 0.0
  var wordsGrowth = 1.0
  var line = 0
  var glow = 0
  var halo = 0
  var joint = 0
  var gold = 0
  var box = 0
  var boxEdge = 0
  var onBox = 0
  var tagTop = 0.0
  var tagLeft = 0.0
}

final class PoseCameraScreen: UIView {
  /// The model's own pictures, filling the view (cut at its sides or top, never stretched) and mirrored.
  private let shown = UIView()
  private let body = BodyOverlay()
  /// The shown picture's width over its height; 0 before the first.
  private var aspect: CGFloat = 0
  private var covered = false
  private var heard: [NSObjectProtocol] = []

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    clipsToBounds = true
    isUserInteractionEnabled = false
    shown.backgroundColor = .black
    shown.layer.contentsGravity = .resizeAspectFill
    shown.layer.masksToBounds = true
    shown.transform = CGAffineTransform(scaleX: -1, y: 1)
    // One over the other: the body over its picture, never beside it.
    addSubview(shown)
    addSubview(body)
    let center = NotificationCenter.default
    heard.append(center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.cover(true)
    })
    heard.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.cover(false)
    })
    covered = UIApplication.shared.applicationState != .active
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("Made in code only.")
  }

  deinit {
    for observer in heard { NotificationCenter.default.removeObserver(observer) }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    place()
    body.frame = bounds
  }

  /// The mirror turns the view about its own middle: its place is set through its middle and size, never its frame.
  private func place() {
    let at = aspect > 0 && bounds.width > 0 && bounds.height > 0 ? laid(bounds.size, aspect: aspect) : bounds
    shown.bounds = CGRect(origin: .zero, size: at.size)
    shown.center = CGPoint(x: at.midX, y: at.midY)
  }

  func setDrawing(_ drawing: Drawing) {
    body.drawing = drawing
  }

  /// One answer: its picture and the body read from it, drawn in the same frame. Nothing while the app is not in front.
  func show(_ answer: PoseAnswer) {
    guard !covered else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    if let picture = answer.picture { shown.layer.contents = picture }
    if answer.aspect > 0, answer.aspect != aspect {
      aspect = answer.aspect
      place()
    }
    body.show(answer.drawn, aspect: answer.aspect)
    CATransaction.commit()
  }

  /// Paused, or gone: no line is left on a picture the model no longer reads.
  func clear() {
    body.show(nil, aspect: 0)
  }

  private func cover(_ on: Bool) {
    covered = on
    guard on else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    shown.layer.contents = nil
    body.show(nil, aspect: 0)
    CATransaction.commit()
  }
}

// The body's drawing, as Kd's drawings of 2026-11-26 and 2026-12-24 have it, in the screen's points: a gold halo and glow
// round each white line, a dark ring on each joint with a gold dot; bright green corners round the person on a wider dark
// line, so they show on any wall, and the words on a green tag over their middle. Android's own sizes (PoseCameraView.kt).
private let haloWidth: CGFloat = 16
private let glowWidth: CGFloat = 7
private let lineWidth: CGFloat = 2.5
private let ringRadius: CGFloat = 7
private let ringWidth: CGFloat = 2
private let dotRadius: CGFloat = 2.5
private let cornerWidth: CGFloat = 5.5
private let cornerEdge: CGFloat = 9
private let cornerArm: CGFloat = 46
private let cornerTurn: CGFloat = 14
private let tagAbove: CGFloat = 10
private let tagSide: CGFloat = 16
private let tagEdge: CGFloat = 1.5
/// How far the tag stays from the screen's edge: the camera screen's own count's (CameraSet.tsx, 16).
private let wordsEdge: CGFloat = 16

/// The person the model found, drawn over the very picture it was read from. The picture fills the view, cut at its sides or
/// top, and is mirrored, so a point at x across the picture lies at the mirror of x on the screen. Nothing when it follows
/// nobody.
final class BodyOverlay: UIView {
  var drawing: Drawing? {
    didSet { setNeedsDisplay() }
  }
  /// x, y, seen and in the picture, for each point; none with nobody.
  private var points: [Float]?
  private var aspect: CGFloat = 0

  override init(frame: CGRect) {
    super.init(frame: frame)
    isOpaque = false
    backgroundColor = .clear
    contentMode = .redraw
    isUserInteractionEnabled = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("Made in code only.")
  }

  func show(_ next: [Float]?, aspect pictureAspect: CGFloat) {
    points = next
    aspect = pictureAspect
    setNeedsDisplay()
  }

  override func draw(_ rect: CGRect) {
    guard let d = drawing, let p = points, p.count == posePoints * 4, let context = UIGraphicsGetCurrentContext() else { return }
    let w = bounds.width
    let h = bounds.height
    guard aspect > 0, w > 0, h > 0 else { return }
    let picture = laid(bounds.size, aspect: aspect)
    let sure = Float(d.sure)
    var xs = [CGFloat](repeating: 0, count: posePoints)
    var ys = [CGFloat](repeating: 0, count: posePoints)
    var seen = [Bool](repeating: false, count: posePoints)
    for k in 0..<posePoints {
      let x = p[k * 4]
      let y = p[k * 4 + 1]
      seen[k] = x.isFinite && y.isFinite && p[k * 4 + 2] >= sure && p[k * 4 + 3] >= sure
      xs[k] = w - (picture.minX + CGFloat(x) * picture.width)
      ys[k] = picture.minY + CGFloat(y) * picture.height
    }
    let ok = { (k: Int) -> Bool in k >= 0 && k < posePoints && seen[k] }

    let bones = UIBezierPath()
    var i = 0
    while i + 1 < d.lines.count {
      let a = d.lines[i]
      let b = d.lines[i + 1]
      i += 2
      if ok(a) && ok(b) {
        bones.move(to: CGPoint(x: xs[a], y: ys[a]))
        bones.addLine(to: CGPoint(x: xs[b], y: ys[b]))
      }
    }
    var joints = 0
    var minX = CGFloat.greatestFiniteMagnitude
    var maxX = -CGFloat.greatestFiniteMagnitude
    var minY = CGFloat.greatestFiniteMagnitude
    var maxY = -CGFloat.greatestFiniteMagnitude
    for k in d.joints where ok(k) {
      joints += 1
      minX = min(minX, xs[k])
      maxX = max(maxX, xs[k])
      minY = min(minY, ys[k])
      maxY = max(maxY, ys[k])
    }
    if bones.isEmpty && joints == 0 { return }
    context.setLineCap(.round)
    context.setLineJoin(.round)

    // The corners round the body, with the head, once enough of it is seen.
    let boxed = joints >= 4
    var middle: CGFloat = 0
    var boxTop: CGFloat = 0
    if boxed {
      if ok(d.nose) {
        minY = min(minY, ys[d.nose])
        maxY = max(maxY, ys[d.nose])
      }
      let room = (maxY - minY) * CGFloat(d.room)
      let boxLeft = minX - room
      boxTop = minY - room * 2
      let right = maxX + room
      let bottom = maxY + room
      middle = (boxLeft + right) / 2
      // Never past a quarter of the box either way: somebody lying down has a low one. Each turns round, not sharp.
      let arm = min(cornerArm, (right - boxLeft) / 4, (bottom - boxTop) / 4)
      let turn = min(cornerTurn, arm / 2)
      let corners = UIBezierPath()
      corners.move(to: CGPoint(x: boxLeft, y: boxTop + arm))
      corners.addLine(to: CGPoint(x: boxLeft, y: boxTop + turn))
      corners.addQuadCurve(to: CGPoint(x: boxLeft + turn, y: boxTop), controlPoint: CGPoint(x: boxLeft, y: boxTop))
      corners.addLine(to: CGPoint(x: boxLeft + arm, y: boxTop))
      corners.move(to: CGPoint(x: right - arm, y: boxTop))
      corners.addLine(to: CGPoint(x: right - turn, y: boxTop))
      corners.addQuadCurve(to: CGPoint(x: right, y: boxTop + turn), controlPoint: CGPoint(x: right, y: boxTop))
      corners.addLine(to: CGPoint(x: right, y: boxTop + arm))
      corners.move(to: CGPoint(x: right, y: bottom - arm))
      corners.addLine(to: CGPoint(x: right, y: bottom - turn))
      corners.addQuadCurve(to: CGPoint(x: right - turn, y: bottom), controlPoint: CGPoint(x: right, y: bottom))
      corners.addLine(to: CGPoint(x: right - arm, y: bottom))
      corners.move(to: CGPoint(x: boxLeft + arm, y: bottom))
      corners.addLine(to: CGPoint(x: boxLeft + turn, y: bottom))
      corners.addQuadCurve(to: CGPoint(x: boxLeft, y: bottom - turn), controlPoint: CGPoint(x: boxLeft, y: bottom))
      corners.addLine(to: CGPoint(x: boxLeft, y: bottom - arm))
      stroke(corners, colour(d.boxEdge), cornerEdge)
      stroke(corners, colour(d.box), cornerWidth)
    }

    stroke(bones, colour(d.halo), haloWidth)
    stroke(bones, colour(d.glow), glowWidth)
    stroke(bones, colour(d.line), lineWidth)

    for k in d.joints where ok(k) {
      let centre = CGPoint(x: xs[k], y: ys[k])
      let ring = UIBezierPath(arcCenter: centre, radius: ringRadius, startAngle: 0, endAngle: .pi * 2, clockwise: true)
      colour(d.joint).setFill()
      ring.fill()
      stroke(ring, colour(d.line), ringWidth)
      colour(d.gold).setFill()
      UIBezierPath(arcCenter: centre, radius: dotRadius, startAngle: 0, endAngle: .pi * 2, clockwise: true).fill()
    }

    if boxed && !d.words.isEmpty {
      // The tag stands a little over the box, in its middle, round at its ends, the words in the middle of it; it grows with
      // the iPhone's text size as the app's own words do, up to the look's most.
      let growth = CGFloat(min(BodyOverlay.textGrowth(traitCollection.preferredContentSizeCategory), d.wordsGrowth))
      let font = BodyOverlay.font(named: d.font, size: CGFloat(d.wordsSize) * growth)
      let words = NSAttributedString(
        string: d.words,
        attributes: [.font: font, .foregroundColor: colour(d.onBox), .kern: CGFloat(d.wordsSpacing) * growth])
      let tagTall = CGFloat(d.wordsLine) * growth
      // Over the corners, but never off the screen's edge or under the clock, where a person filling the picture would put
      // them, and under the count and past the torch's lane, which are drawn over it (`tagTop`, `tagLeft`).
      let inside = safeAreaInsets
      let tagWide = words.size().width + tagSide * 2
      let x = max(inside.left + wordsEdge, CGFloat(d.tagLeft), min(middle - tagWide / 2, w - inside.right - wordsEdge - tagWide))
      let y = max(inside.top + wordsEdge / 4, CGFloat(d.tagTop), boxTop - tagAbove - tagTall)
      let tag = CGRect(x: x, y: y, width: tagWide, height: tagTall)
      colour(d.boxEdge).setFill()
      UIBezierPath(roundedRect: tag.insetBy(dx: -tagEdge, dy: -tagEdge), cornerRadius: tagTall / 2 + tagEdge).fill()
      colour(d.box).setFill()
      UIBezierPath(roundedRect: tag, cornerRadius: tagTall / 2).fill()
      words.draw(at: CGPoint(x: x + tagSide, y: y + (tagTall - (font.ascender - font.descender)) / 2))
    }
  }

  private func stroke(_ path: UIBezierPath, _ colour: UIColor, _ width: CGFloat) {
    path.lineWidth = width
    path.lineCapStyle = .round
    path.lineJoinStyle = .round
    colour.setStroke()
    path.stroke()
  }

  /// A colour as the app hands it over (React Native's own number: alpha, red, green, blue).
  private func colour(_ argb: Int) -> UIColor {
    let n = UInt32(truncatingIfNeeded: argb)
    return UIColor(
      red: CGFloat((n >> 16) & 0xFF) / 255,
      green: CGFloat((n >> 8) & 0xFF) / 255,
      blue: CGFloat(n & 0xFF) / 255,
      alpha: CGFloat((n >> 24) & 0xFF) / 255)
  }

  /// The look's font by the name the app loaded it under (expo-font's own name for it), else a bold one of the iPhone's.
  static func font(named name: String, size: CGFloat) -> UIFont {
    let real = UIFont.fontNames(forFamilyName: name).first ?? name
    return UIFont(name: real, size: size) ?? UIFont(name: name, size: size) ?? UIFont.boldSystemFont(ofSize: size)
  }

  /// How much the app's own words grow at the iPhone's text size: React Native's table (RCTAccessibilityManager), the
  /// one every other word on the camera screen grows by.
  static func textGrowth(_ size: UIContentSizeCategory) -> Double {
    switch size {
    case .extraSmall: return 0.823
    case .small: return 0.882
    case .medium: return 0.941
    case .large: return 1.0
    case .extraLarge: return 1.118
    case .extraExtraLarge: return 1.235
    case .extraExtraExtraLarge: return 1.353
    case .accessibilityMedium: return 1.786
    case .accessibilityLarge: return 2.143
    case .accessibilityExtraLarge: return 2.643
    case .accessibilityExtraExtraLarge: return 3.143
    case .accessibilityExtraExtraExtraLarge: return 3.571
    default: return 1.0
    }
  }
}

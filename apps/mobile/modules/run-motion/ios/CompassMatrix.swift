import Foundation

/// The way the phone is turned, from what an iPhone reads, as Android's rotation matrix (ROADMAP Stage 5 41c), so that one
/// code works out the way the phone points on both phones (src/screens/running/compassHeading.ts, where every way of holding
/// a phone is tested). Built from two readings Apple gives in the phone's own axes, the same axes as Android's (x to the
/// right edge, y to the top, z out of the screen): the pull of gravity (CMDeviceMotion.gravity, in g) and the earth's
/// magnetic field (CMDeviceMotion.magneticField, in microtesla), with Android's own sums (SensorManager.getRotationMatrix).
/// Apple's gravity points down, where Android's accelerometer reads up (a phone lying face up: Apple z = -1 g, Android
/// z = +9.81 m/s²), so it is turned over first. From outside this code: Expo's own motion module reports Apple's
/// `(userAcceleration + gravity) × g` on an iPhone and, to match it, Android's `accelerometer − 2 × gravity`, Android's
/// gravity pointing up (expo/expo, packages/expo-sensors, DeviceMotionModule.swift and .kt, read 2026-12-10); a real iPhone
/// lying face up confirms it at the sitting. Plain Swift with no iPhone in it, so the Mac checks it with no simulator.
enum CompassMatrix {
  /// Under this much pull (in m/s², squared) the phone is falling and has no way down: Android's own limit.
  static let freeFallSquared = 0.01 * 9.80665 * 9.80665
  /// Under this, the field lies along gravity and gives no way on the ground: Android's own limit.
  static let leastLevelField = 0.1

  /// Android's rotation matrix, row by row (the phone's axes in east, north and up), or nil when the phone is falling or
  /// the field gives no way on the ground. `gravity`: Apple's, in g, pointing down; `field`: microtesla.
  static func rotation(gravity: (x: Double, y: Double, z: Double), field: (x: Double, y: Double, z: Double)) -> [Double]? {
    // Android's accelerometer at rest: up, in m/s².
    let ax = -gravity.x * ShakeSeconds.metresPerG
    let ay = -gravity.y * ShakeSeconds.metresPerG
    let az = -gravity.z * ShakeSeconds.metresPerG
    let ex = field.x
    let ey = field.y
    let ez = field.z
    let all = [ax, ay, az, ex, ey, ez]
    guard all.allSatisfy({ $0.isFinite }) else { return nil }
    let normSquaredA = ax * ax + ay * ay + az * az
    guard normSquaredA >= freeFallSquared else { return nil }
    // East: the field crossed with up.
    var hx = ey * az - ez * ay
    var hy = ez * ax - ex * az
    var hz = ex * ay - ey * ax
    let normH = (hx * hx + hy * hy + hz * hz).squareRoot()
    guard normH >= leastLevelField else { return nil }
    hx /= normH
    hy /= normH
    hz /= normH
    let invA = 1 / normSquaredA.squareRoot()
    let ux = ax * invA
    let uy = ay * invA
    let uz = az * invA
    // North: up crossed with east.
    let mx = uy * hz - uz * hy
    let my = uz * hx - ux * hz
    let mz = ux * hy - uy * hx
    return [hx, hy, hz, mx, my, mz, ux, uy, uz]
  }

  /// How sure the field is, on Android's scale (3 high, 2 medium, 1 low, 0 unreliable), from Apple's calibration
  /// (CMMagneticFieldCalibrationAccuracy: -1 uncalibrated, 0 low, 1 medium, 2 high).
  static func status(calibration: Int) -> Int {
    min(3, max(0, calibration + 1))
  }

  /// How far magnetic north lies east of true north, in degrees from -180 to 180, from an iPhone's two headings of the
  /// same edge (CLHeading's trueHeading and magneticHeading); nil when the true one is not known (negative).
  static func declination(trueHeading: Double, magneticHeading: Double) -> Double? {
    guard trueHeading >= 0, magneticHeading >= 0, trueHeading.isFinite, magneticHeading.isFinite else { return nil }
    let d = (trueHeading - magneticHeading).truncatingRemainder(dividingBy: 360)
    if d > 180 { return d - 360 }
    if d < -180 { return d + 360 }
    return d
  }
}

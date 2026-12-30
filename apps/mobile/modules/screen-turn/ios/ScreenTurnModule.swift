import CoreMotion
import ExpoModulesCore
import UIKit

// The camera screen turned with the iPhone (ROADMAP Stage 5 53q-i; Android's ScreenTurnModule.kt): how the iPhone is held, by its
// own gravity reading, handed to the app about eight times a second while the camera screen listens, and the way up the app then
// asks for. The sensor and not the iPhone's own turning, so it works with the iPhone's rotation lock on, as its own camera does. The
// rule for what is a turn is the app's (src/camera/phoneWay.ts). Nothing is kept.
public final class ScreenTurnModule: Module {
  private let motion = CMMotionManager()
  #if targetEnvironment(simulator)
  private let simulated = SimulatedTilt()
  #endif
  private var listening = false

  public func definition() -> ModuleDefinition {
    Name("ScreenTurn")

    Events("onTilt")

    OnStartObserving("onTilt") {
      self.listening = true
      self.start()
    }

    OnStopObserving("onTilt") {
      self.listening = false
      self.stop()
    }

    OnAppEntersForeground {
      if self.listening { self.start() }
    }

    OnAppEntersBackground {
      self.stop()
    }

    /// The app's screen upright, or on its side with the iPhone's top to the "left" or to the "right".
    AsyncFunction("turnTo") { (way: String) in
      ScreenTurn.ask(way)
    }.runOnQueue(.main)

    // The app's own code went (a reload of a folder's copy): the camera screen with it, so upright again.
    OnDestroy {
      self.stop()
      DispatchQueue.main.async { ScreenTurn.ask("upright") }
    }
  }

  /// Asked for as often as the camera asks for its own (pose-camera's PoseOpening.swift, `motionEvery`), never less: Apple says that
  /// two readers of the motion can change how often each is told, and the camera needs its own about every 20 ms to know whether the
  /// iPhone moved (round one, L1).
  private static let everySeconds = 0.02
  /// Handed to the app no more often than this, as Android's.
  private static let leastSeconds = 0.12
  private var sentAt = 0.0

  private func start() {
    #if targetEnvironment(simulator)
    simulated.start { [weak self] gravity in self?.sendEvent("onTilt", ["gravity": gravity]) }
    #endif
    guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
    motion.deviceMotionUpdateInterval = ScreenTurnModule.everySeconds
    motion.startDeviceMotionUpdates(to: .main) { [weak self] reading, _ in
      guard let self, let reading, abs(reading.timestamp - self.sentAt) >= ScreenTurnModule.leastSeconds else { return }
      self.sentAt = reading.timestamp
      let g = reading.gravity
      // Apple's points the way Earth pulls, in g; Android's the way the phone is held against it, in m/s²: turned over and scaled,
      // as the camera's own reading is (pose-camera's PhoneAxes.swift), so the app reads both phones alike.
      let scale = -9.80665
      self.sendEvent("onTilt", ["gravity": [g.x * scale, g.y * scale, g.z * scale]])
    }
  }

  private func stop() {
    #if targetEnvironment(simulator)
    simulated.stop()
    #endif
    if motion.isDeviceMotionActive { motion.stopDeviceMotionUpdates() }
  }
}

#if targetEnvironment(simulator)
/// Apple's simulator has no gravity: there alone the way the simulated iPhone is turned (Device, Rotate; the walk's own step)
/// stands in for it, so the camera screen on its side has a picture too. In no app for a real iPhone.
private final class SimulatedTilt {
  private var timer: Timer?

  func start(_ send: @escaping ([Double]) -> Void) {
    DispatchQueue.main.async {
      guard self.timer == nil else { return }
      UIDevice.current.beginGeneratingDeviceOrientationNotifications()
      self.timer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { _ in
        switch UIDevice.current.orientation {
        // Apple's names for the iPhone itself: "landscape left" has its top to the left.
        case .landscapeLeft: send([9.80665, 0, 0])
        case .landscapeRight: send([-9.80665, 0, 0])
        default: send([0, 9.80665, 0])
        }
      }
    }
  }

  func stop() {
    DispatchQueue.main.async {
      guard let timer = self.timer else { return }
      timer.invalidate()
      self.timer = nil
      UIDevice.current.endGeneratingDeviceOrientationNotifications()
    }
  }
}
#endif

/// Which ways up the iPhone may show the app: upright, as its settings say (`orientation: "portrait"` in app.config.ts), but while
/// the camera screen asks for the iPhone on its side, that one way alone, so the iPhone's own rotation lock does not hold it upright.
/// Read and set on the main thread.
enum ScreenTurn {
  /// Expo's own for a portrait app: upright, and upside down, which an iPhone never shows.
  static let upright: UIInterfaceOrientationMask = [.portrait, .portraitUpsideDown]

  private(set) static var allowed = upright

  /// "left": the iPhone's top to the left, which Apple calls landscape right (its foot, once the home button, is at the right).
  static func mask(_ way: String) -> UIInterfaceOrientationMask {
    switch way {
    case "left": return .landscapeRight
    case "right": return .landscapeLeft
    default: return upright
    }
  }

  static func ask(_ way: String) {
    let next = mask(way)
    guard next != allowed else { return }
    allowed = next
    for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
      // Every page and box over the app is asked again which ways up it may be shown, then the iPhone is asked to turn.
      for window in scene.windows {
        var page = window.rootViewController
        while let now = page {
          now.setNeedsUpdateOfSupportedInterfaceOrientations()
          page = now.presentedViewController
        }
      }
      // Refused (the app in a window of its own), the app stays as it is shown and the camera reads that way up.
      scene.requestGeometryUpdate(.iOS(interfaceOrientations: next)) { _ in }
    }
  }
}

/// Asked by the iPhone each time it wants to know which ways up it may show the app.
public final class ScreenTurnDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
    ScreenTurn.allowed
  }
}

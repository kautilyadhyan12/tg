import CoreBluetooth
import ExpoModulesCore

// Heart rate from a strap or a watch on an iPhone (ROADMAP Stage 5 41e; Android's is in android/, 37f-i, 37n, 37v): the same
// functions under the same name, handing over the same things, so the app's own code decides on both phones alike
// (src/heart/monitor.ts, and packages/shared/src/heartRate.ts, which reads the bytes). Apple's Core Bluetooth, and the one
// Heart Rate service every strap and broadcasting watch speaks (0x180D, its measurement 0x2A37).
//
// Only the monitor the person picked is ever connected, by the name this iPhone gives it (a UUID: an iPhone shows an app no
// Bluetooth address). Looking for monitors (`scan`) connects to none. An iPhone has no pairing for an app to ask for: a watch
// that wants it makes the iPhone show its own box as it is asked for its heart rate, and the iPhone knows it by the same name
// after. What to do next is decided in StrapRules.swift, which the Mac checks by itself (check/ios/main.swift).
//
// Held by the app, not by its screen: with "bluetooth-central" (app.config.ts, IPHONE_BACKGROUND) the iPhone hands each
// reading over with the screen locked, and each is kept here, with the phone's time it came at, until the app takes it.

public class HeartRateModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HeartRate")
    Events("found", "bond")

    /// "on", "off" (Bluetooth switched off) or "none" (no Bluetooth Low Energy). "on" while Bluetooth is not allowed:
    /// its state cannot be read without asking, and `allowed` says why there is no monitor.
    Function("radio") { () -> String in Strap.shared.radio() }

    /// Whether the person allowed Bluetooth for KWAZO.
    Function("allowed") { () -> Bool in CBManager.authorization == .allowedAlways }

    /// Whether Apple's "would like to use Bluetooth" box can still be shown: the person has not answered it yet.
    Function("canAsk") { () -> Bool in CBManager.authorization == .notDetermined }

    /// Shows Apple's box where it can still be shown: "granted"; "blocked" where only Settings can allow it now.
    AsyncFunction("ask") { (promise: Promise) in
      Strap.shared.ask { answer in promise.resolve(answer) }
    }

    /// Android 11 and older's question; an iPhone needs no Location to find a monitor.
    Function("locationOff") { () -> Bool in false }

    /// Look for heart rate monitors for 30 s; each heard is sent as "found". False when it cannot.
    Function("scan") { () -> Bool in
      Strap.shared.scan { [weak self] found in self?.sendEvent("found", found) }
    }
    Function("stopScan") { Strap.shared.stopScan() }

    /// Connect to this monitor, and again whenever it comes back in reach or Bluetooth comes on again, until `unwatch`.
    /// False when it may not (Bluetooth not allowed): the app asks again later.
    Function("watch") { (id: String) -> Bool in Strap.shared.watch(id) }
    Function("unwatch") { Strap.shared.unwatch() }

    /// Every reading since the last take, and forgets them: { device, at, bytes }.
    Function("take") { () -> [[String: Any]] in Strap.shared.take() }

    /// The monitor watched, whether it is connected, and whether the iPhone is listening for it before connecting.
    Function("status") { () -> [String: Any] in Strap.shared.status() }

    /// Apple's own "Turn On Bluetooth" box, with its way to Settings.
    Function("askRadio") { () -> Bool in Strap.shared.askRadio() }

    /// Android's pairing (37f-ii-b): on an iPhone, a monitor that wants pairing makes the iPhone ask the person, so an app
    /// has no list and nothing to ask.
    Function("bonded") { () -> [String] in [] }
    Function("pair") { (_: String) -> String in "failed" }
    Function("bondState") { (_: String) -> String in "unknown" }

    OnDestroy { Strap.shared.stopScan() }
  }
}

private let heartService = CBUUID(string: "180D")
private let heartMeasurement = CBUUID(string: "2A37")

/// The phone's uptime clock, in seconds: the rules' clock.
private func uptime() -> Double { ProcessInfo.processInfo.systemUptime }

/// The iPhone's Bluetooth for the heart rate: looking for monitors in the box, and the one monitor the app watches. Everything
/// is done on its own queue, where Core Bluetooth answers it; the app's calls wait there for their answer (`on`).
private final class Strap: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  static let shared = Strap()
  /// Looking stops by itself after this (the box's own 30 s).
  private static let scanSeconds = 30.0
  /// Apple's box is answered within this, or the app is told no and asks again from its own button.
  private static let askMostSeconds = 120.0

  private let queue = DispatchQueue(label: "heart-rate", qos: .userInitiated)
  /// Made once Bluetooth is allowed, or when the person asks: making it is what shows Apple's box.
  private var central: CBCentralManager?
  private var rules = StrapRules()
  /// The watched monitor while it is being connected or is connected; nil while it is listened for, or given up on.
  private var held: CBPeripheral?
  /// Listening for the watched monitor, not yet known to this iPhone, to connect it as soon as it is heard.
  private var finding = false
  /// The box is looking for monitors: each heard is handed over here.
  private var looking: (([String: Any]) -> Void)?
  private var lookingRound = 0
  /// Each connection's own number: a timer set for an earlier one does nothing.
  private var connection = 0
  private var asking: [(String) -> Void] = []
  /// Each ask's own number: only the newest ask's timer answers the asks still waiting.
  private var askingRound = 0
  private var powerAlert: CBCentralManager?

  /// For the app's calls alone: Core Bluetooth's answers already run on the queue.
  private func on<T>(_ work: () -> T) -> T { queue.sync(execute: work) }

  private func manager() -> CBCentralManager {
    if let central { return central }
    let made = CBCentralManager(delegate: self, queue: queue, options: [CBCentralManagerOptionShowPowerAlertKey: false])
    central = made
    return made
  }

  /// The manager, made only where it shows no box: once the person allowed Bluetooth.
  private func allowedManager() -> CBCentralManager? {
    CBManager.authorization == .allowedAlways ? manager() : nil
  }

  // ── What the app calls ──────────────────────────────────────────────────────────────────────────

  func radio() -> String {
    on {
      guard let manager = allowedManager() else { return "on" }
      switch manager.state {
      case .poweredOff: return "off"
      case .unsupported: return "none"
      // "unknown" for a moment after it is made, "resetting" for a moment: never said to be off.
      default: return "on"
      }
    }
  }

  func ask(_ answer: @escaping (String) -> Void) {
    queue.async {
      switch CBManager.authorization {
      case .allowedAlways: answer("granted")
      case .notDetermined:
        self.asking.append(answer)
        _ = self.manager()
        self.askingRound += 1
        let round = self.askingRound
        self.queue.asyncAfter(deadline: .now() + Strap.askMostSeconds) {
          if round == self.askingRound { self.answerAsking(late: true) }
        }
      default: answer("blocked")
      }
    }
  }

  func scan(_ send: @escaping ([String: Any]) -> Void) -> Bool {
    on {
      guard let manager = allowedManager(), manager.state != .poweredOff, manager.state != .unsupported else { return false }
      looking = send
      lookingRound += 1
      let round = lookingRound
      queue.asyncAfter(deadline: .now() + Strap.scanSeconds) { [weak self] in
        guard let self, self.lookingRound == round else { return }
        self.endLooking()
      }
      // Bluetooth just coming on: looking starts when it is on (centralManagerDidUpdateState).
      if manager.state == .poweredOn {
        tellConnected()
        startScanning()
      }
      return true
    }
  }

  func stopScan() {
    on { endLooking() }
  }

  func watch(_ id: String) -> Bool {
    on {
      guard let manager = allowedManager(), let wanted = StrapRules.idOf(id) else { return false }
      if rules.watched == wanted, held != nil || finding || manager.state != .poweredOn { return true }
      stopFinding()
      letGo()
      _ = rules.watch(wanted)
      start()
      return true
    }
  }

  func unwatch() {
    on {
      rules.unwatch()
      stopFinding()
      letGo()
    }
  }

  func take() -> [[String: Any]] {
    on { rules.take().map { sample -> [String: Any] in ["device": sample.device, "at": sample.at, "bytes": sample.bytes] } }
  }

  func status() -> [String: Any] {
    on { ["device": rules.watched.map { $0 as Any } ?? NSNull(), "connected": rules.connected, "finding": finding] }
  }

  func askRadio() -> Bool {
    on {
      guard CBManager.authorization == .allowedAlways else { return false }
      // Apple shows its box when a manager is made with it asked for while Bluetooth is off; held a moment, then let go.
      powerAlert = CBCentralManager(delegate: nil, queue: queue, options: [CBCentralManagerOptionShowPowerAlertKey: true])
      queue.asyncAfter(deadline: .now() + 10) { [weak self] in self?.powerAlert = nil }
      return true
    }
  }

  // ── On the queue ────────────────────────────────────────────────────────────────────────────────

  private func answerAsking(late: Bool) {
    let status = CBManager.authorization
    if asking.isEmpty || (status == .notDetermined && !late) { return }
    let answer = status == .allowedAlways ? "granted" : status == .notDetermined ? "denied" : "blocked"
    let waiting = asking
    asking.removeAll()
    for one in waiting { one(answer) }
  }

  private func startScanning() {
    guard let central, central.state == .poweredOn, looking != nil || finding else { return }
    central.scanForPeripherals(withServices: [heartService], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
  }

  private func stopScanningIfIdle() {
    guard looking == nil, !finding, let central, central.state == .poweredOn else { return }
    central.stopScan()
  }

  private func endLooking() {
    looking = nil
    lookingRound += 1
    stopScanningIfIdle()
  }

  private func stopFinding() {
    finding = false
    stopScanningIfIdle()
  }

  /// Monitors this iPhone is connected to already (the one the app watches, or one another app holds) say nothing while
  /// connected, so looking would never hear them: they are handed over first, as the nearest, which they are.
  private func tellConnected() {
    guard let looking, let central else { return }
    for one in central.retrieveConnectedPeripherals(withServices: [heartService]) {
      looking(["id": one.identifier.uuidString, "name": one.name ?? "", "rssi": 0, "type": "unknown"])
    }
  }

  /// Connect to the watched monitor: the one this iPhone knows by that name; otherwise listen for it first. With Bluetooth
  /// off nothing is done: Bluetooth coming on starts it.
  private func start() {
    guard let wanted = rules.watched, let uuid = UUID(uuidString: wanted), let central, central.state == .poweredOn else { return }
    if let known = central.retrievePeripherals(withIdentifiers: [uuid]).first {
      connect(known)
    } else {
      finding = true
      startScanning()
    }
  }

  /// The iPhone keeps a connection asked for until the monitor is in reach: no time limit, nothing to call again.
  private func connect(_ monitor: CBPeripheral) {
    connection += 1
    held = monitor
    monitor.delegate = self
    central?.connect(monitor, options: nil)
  }

  private func letGo() {
    connection += 1
    guard let was = held else { return }
    held = nil
    central?.cancelPeripheralConnection(was)
  }

  private func scheduleQuietCheck() {
    let mine = connection
    queue.asyncAfter(deadline: .now() + StrapRules.quietSeconds) { [weak self] in self?.checkQuiet(mine) }
  }

  /// Connected and nothing heard for too long (the rules): let go, and the drop connects it again, which asks it again.
  private func checkQuiet(_ mine: Int) {
    guard mine == connection, let monitor = held, rules.connected else { return }
    if rules.quiet(at: uptime()) {
      central?.cancelPeripheralConnection(monitor)
    } else {
      scheduleQuietCheck()
    }
  }

  private func missAndDrop(_ monitor: CBPeripheral) {
    rules.missed()
    central?.cancelPeripheralConnection(monitor)
  }

  /// The watched monitor's connection is over, or never began: called again, later, or not at all, as the rules decided.
  private func after(_ monitor: CBPeripheral, _ decided: AfterDrop) {
    if decided == .notOurs { return }
    connection += 1
    guard central?.state == .poweredOn else {
      rules.radioOff()
      return
    }
    switch decided {
    case .connectAgain:
      connect(monitor)
    case .tryLater:
      held = nil
      let mine = connection
      queue.asyncAfter(deadline: .now() + StrapRules.tryAgainSeconds) { [weak self] in
        guard let self, self.connection == mine, self.held == nil, !self.finding else { return }
        self.start()
      }
    case .nothing, .notOurs:
      held = nil
    }
  }

  // ── Core Bluetooth's answers ───────────────────────────────────────────────────────────────────

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    guard central === self.central else { return }
    answerAsking(late: false)
    if central.state == .poweredOn {
      // Bluetooth on (or the manager just made): the monitor watched is tried afresh, and looking goes on.
      if rules.watched != nil {
        finding = false
        letGo()
        rules.radioOn()
        start()
      }
      tellConnected()
      startScanning()
    } else {
      // Off, or no longer allowed: the iPhone has let every connection go. Bluetooth coming on connects it afresh.
      finding = false
      held = nil
      connection += 1
      rules.radioOff()
    }
  }

  func centralManager(_ central: CBCentralManager, didDiscover monitor: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
    let id = monitor.identifier.uuidString
    if let looking {
      let name = monitor.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? ""
      looking(["id": id, "name": name, "rssi": rssi.intValue, "type": "unknown"])
    }
    // Only the monitor picked is ever connected: a stranger's strap near by is passed by.
    if finding, held == nil, rules.isWatched(id) {
      stopFinding()
      connect(monitor)
    }
  }

  func centralManager(_ central: CBCentralManager, didConnect monitor: CBPeripheral) {
    guard monitor === held else {
      // Connected after it was let go: not the monitor watched now.
      central.cancelPeripheralConnection(monitor)
      return
    }
    rules.connectedNow(at: uptime())
    scheduleQuietCheck()
    monitor.discoverServices([heartService])
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect monitor: CBPeripheral, error: Error?) {
    guard monitor === held else { return }
    after(monitor, rules.failedToConnect())
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral monitor: CBPeripheral, error: Error?) {
    guard monitor === held else { return }
    after(monitor, rules.disconnected(at: uptime()))
  }

  func peripheral(_ monitor: CBPeripheral, didDiscoverServices error: Error?) {
    guard monitor === held else { return }
    guard error == nil, let service = monitor.services?.first(where: { $0.uuid == heartService }) else {
      missAndDrop(monitor)
      return
    }
    monitor.discoverCharacteristics([heartMeasurement], for: service)
  }

  func peripheral(_ monitor: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard monitor === held, service.uuid == heartService else { return }
    guard error == nil, let measurement = service.characteristics?.first(where: { $0.uuid == heartMeasurement }),
      measurement.properties.contains(.notify)
    else {
      missAndDrop(monitor)
      return
    }
    rules.askingNow(at: uptime())
    monitor.setNotifyValue(true, for: measurement)
  }

  func peripheral(_ monitor: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
    guard monitor === held, characteristic.uuid == heartMeasurement else { return }
    if let error {
      let said = error as NSError
      // A pairing the person refused, or let go, is never called again by itself, so the box is not raised again and
      // again (Android's 37v, H2): the rules decide from Apple's answer.
      rules.notifyFailed(domain: said.domain, code: said.code)
      central?.cancelPeripheralConnection(monitor)
      return
    }
    rules.askedNow(at: uptime())
  }

  // The monitor says its services moved: read them again, and ask for the heart rate again.
  func peripheral(_ monitor: CBPeripheral, didModifyServices invalidatedServices: [CBService]) {
    guard monitor === held, invalidatedServices.contains(where: { $0.uuid == heartService }) else { return }
    monitor.discoverServices([heartService])
  }

  func peripheral(_ monitor: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard error == nil, monitor === held, characteristic.uuid == heartMeasurement, let value = characteristic.value else { return }
    let at = Date().timeIntervalSince1970 * 1000
    _ = rules.keep(from: monitor.identifier.uuidString, atMs: at, bytes: value.map { Int($0) }, now: uptime())
  }
}

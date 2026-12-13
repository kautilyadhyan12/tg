// The heart strap on an iPhone (ROADMAP Stage 5 41e), held to the app's own code from this side. The Swift rules are checked
// on GitHub's Mac (modules/heart-rate/check/ios); here, what links them to the app and to Android's: the same numbers, a
// notification the app can read, every function the app calls in both phones' code, the readings kept with the screen
// locked, and the check run before the app is built.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bluetoothAskSchema, phoneHeartSamplesSchema } from "@app/shared";

const here = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(here, path), "utf8");
const rules = read("modules/heart-rate/ios/StrapRules.swift");
const module = read("modules/heart-rate/ios/HeartRateModule.swift");
const android = read("modules/heart-rate/android/src/main/java/expo/modules/heartrate/HeartRateModule.kt");

/** A number the Swift rules set: `static let name = 15.0`. */
function swiftNumber(name: string): number {
  const found = new RegExp(`static let ${name} = ([\\d_.]+)\\n`).exec(rules)?.[1];
  if (found === undefined) throw new Error(`${name} is not in StrapRules.swift`);
  return Number(found.replaceAll("_", ""));
}

/** A number Android's strap code sets: `const val NAME = 15_000L` or `private const val NAME = 3`. */
function kotlinNumber(name: string): number {
  const found = new RegExp(`const val ${name} = ([\\d_]+)L?\\n`).exec(android)?.[1];
  if (found === undefined) throw new Error(`${name} is not in Android's HeartRateModule.kt`);
  return Number(found.replaceAll("_", ""));
}

describe("an iPhone calls a strap again as Android does", () => {
  it.each([
    ["quietSeconds", "QUIET_MS", 1000],
    ["tryAgainSeconds", "TRY_AGAIN_MS", 1000],
    ["noHeartMost", "NO_HEART_MOST", 1],
    ["waitingMost", "MOST_WAITING", 1],
  ] as const)("%s is Android's %s", (swift, kotlin, scale) => {
    expect(swiftNumber(swift) * scale).toBe(kotlinNumber(kotlin));
  });

  it("the time the iPhone's own pairing box may be open is longer than a quiet strap's, never the whole run", () => {
    expect(swiftNumber("askingMostSeconds")).toBeGreaterThan(swiftNumber("quietSeconds"));
    expect(swiftNumber("askingMostSeconds")).toBeLessThanOrEqual(60);
    // A drop this long after asking is the person's answer to the box; sooner, a strap gone out of reach (the re-check's L5).
    expect(swiftNumber("askingBoxSeconds")).toBeGreaterThan(0);
    expect(swiftNumber("askingBoxSeconds")).toBeLessThan(swiftNumber("quietSeconds"));
  });
});

describe("what an iPhone hands over is what the app reads", () => {
  const sample = (bytes: number) => [{ device: "8E2F1A3C-5B7D-4E19-A0C6-3F2B9D1E7A40", at: 1_765_000_000_000, bytes: Array.from({ length: bytes }, () => 16) }];

  it("the longest notification kept is the longest the app takes; one longer would lose the whole take", () => {
    const most = swiftNumber("bytesMost");
    expect(phoneHeartSamplesSchema.safeParse(sample(most)).success).toBe(true);
    expect(phoneHeartSamplesSchema.safeParse(sample(most + 1)).success).toBe(false);
  });

  it("an iPhone's name for a monitor fits where the app keeps it", () => {
    expect(phoneHeartSamplesSchema.safeParse(sample(7)).success).toBe(true);
  });

  it("a whole queue at its most is one take the app accepts", () => {
    const most = swiftNumber("waitingMost");
    const queue = Array.from({ length: most }, (_, i) => ({ device: "8E2F1A3C-5B7D-4E19-A0C6-3F2B9D1E7A40", at: 1_765_000_000_000 + i * 1000, bytes: [16, 120] }));
    expect(phoneHeartSamplesSchema.safeParse(queue).success).toBe(true);
  });

  it("each reading is handed over with its monitor, its time and its bytes as numbers, never as data the app cannot read", () => {
    expect(module).toContain('["device": sample.device, "at": sample.at, "bytes": sample.bytes]');
    expect(module).toContain("bytes: value.map { Int($0) }");
    expect(module).toContain("let at = Date().timeIntervalSince1970 * 1000");
  });

  it("Apple's answer to its Bluetooth box is read, and anything else is not allowed", () => {
    expect(bluetoothAskSchema.parse("granted")).toBe("granted");
    expect(bluetoothAskSchema.parse("blocked")).toBe("blocked");
    expect(bluetoothAskSchema.parse(undefined)).toBe("denied");
    expect(bluetoothAskSchema.parse("allowedAlways")).toBe("denied");
  });
});

// The module's own control flow runs only on an iPhone (no simulator has Bluetooth): each of Core Bluetooth's answers is
// handed to the rules, which decide, and which the Mac checks (round one, tests 2). Here, that each answer is handed over.
describe("each of Core Bluetooth's answers is decided by the rules", () => {
  it("a drop and a failed connection go to the rules, and what they decide is done", () => {
    expect(module).toContain("didDisconnectPeripheral monitor: CBPeripheral, error: Error?) {\n    guard monitor === held else { return }\n    after(monitor, rules.disconnected(at: uptime()))");
    expect(module).toContain("didFailToConnect monitor: CBPeripheral, error: Error?) {\n    guard monitor === held else { return }\n    after(monitor, rules.failedToConnect())");
    expect(module).toContain("    if decided == .notOurs { return }\n");
    expect(module).toContain("    switch decided {\n    case .connectAgain:\n      connect(monitor)\n    case .tryLater:");
  });

  it("asking refused goes to the rules with Apple's own answer, and the connection is let go", () => {
    expect(module).toContain("rules.notifyFailed(domain: said.domain, code: said.code)\n      central?.cancelPeripheralConnection(monitor)");
    // Asking begins only when the measurement is asked for, and its answer ends it.
    expect(module).toContain("rules.askingNow(at: uptime())\n    monitor.setNotifyValue(true, for: measurement)");
    expect(module).toContain("    rules.askedNow(at: uptime())\n  }");
  });

  it("the quiet check lets go when the rules say quiet, and unwatch lets go of the monitor held", () => {
    expect(module).toContain("if rules.quiet(at: uptime()) {\n      central?.cancelPeripheralConnection(monitor)");
    expect(module).toContain("      rules.unwatch()\n      stopFinding()\n      letGo()");
  });

  it("each ask of Apple's box has its own timer (round one, L3)", () => {
    expect(module).toContain("if round == self.askingRound { self.answerAsking(late: true) }");
  });
});

describe("the worst thing: only the monitor picked", () => {
  it("every reading is kept through the rules, which keep only the one watched; looking connects none", () => {
    expect(module.match(/rules\.keep\(/g)).toHaveLength(1);
    expect(module).toContain("_ = rules.keep(from: monitor.identifier.uuidString,");
    // Connected only where the rules say it is the one watched, or the iPhone knows it by the name watched.
    expect(module).toContain("if finding, held == nil, rules.isWatched(id) {");
    expect(module).toContain("central.retrievePeripherals(withIdentifiers: [uuid]).first");
    expect(module.match(/\.connect\(/g)).toHaveLength(1);
  });
});

/** The functions the app's description of the strap code names (`name(` or `name?(` at the start of a line). */
function named(): string[] {
  const body = read("src/heart/heartNative.ts").split(/export interface HeartNative \{/)[1]?.split(/\n\}/)[0] ?? "";
  return [...body.matchAll(/^ {2}(\w+)\??\(/gm)].map((m) => m[1] ?? "").filter((n) => n !== "addListener");
}

describe("every function the app calls is in both phones' code", () => {
  it("src/heart/heartNative.ts", () => {
    const names = named();
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      // A definition's own line, never a name in a comment.
      expect(module, `${name} on an iPhone`).toMatch(new RegExp(`^\\s*(Async)?Function\\("${name}"\\)`, "m"));
      // Apple's Bluetooth box is an iPhone's alone: Android asks in the app's own code.
      if (name !== "canAsk" && name !== "ask") expect(android, `${name} on Android`).toMatch(new RegExp(`^\\s*Function\\("${name}"\\)`, "m"));
    }
  });

  it("the monitors heard are sent under the name the app listens for", () => {
    expect(module).toContain('Events("found", "bond")');
    expect(module).toContain('sendEvent("found"');
  });

  it("is built into the iPhone app with Apple's Bluetooth, its check is not", () => {
    const config = JSON.parse(read("modules/heart-rate/expo-module.config.json")) as { platforms: string[]; apple?: { modules: string[] } };
    expect(config.platforms).toContain("apple");
    expect(config.apple?.modules).toEqual(["HeartRateModule"]);
    const podspec = read("modules/heart-rate/ios/HeartRate.podspec");
    expect(podspec).toContain("s.source_files   = '*.swift'");
    expect(podspec).toContain(":ios => '16.4'");
    expect(podspec).toContain("s.frameworks     = 'CoreBluetooth'");
  });

  it("the iPhone check compiles and runs the strap's check before it builds the app", () => {
    const workflow = read("../../.github/workflows/iphone.yml");
    const voice = workflow.indexOf("- name: the run's voice on iPhone");
    const heart = workflow.indexOf("- name: the heart strap on iPhone");
    const build = workflow.indexOf("- name: this machine");
    expect(heart).toBeGreaterThan(voice);
    expect(build).toBeGreaterThan(heart);
    expect(workflow).toContain('swiftc -o "$RUNNER_TEMP/heart-rate-check" ios/StrapRules.swift check/ios/main.swift');
    expect(workflow).toContain('"$RUNNER_TEMP/heart-rate-check"');
  });
});

describe("Apple's Bluetooth box is shown only when the person asks for a monitor", () => {
  it("the Bluetooth manager is made only once allowed, or in `ask`", () => {
    expect(module.match(/CBCentralManager\(delegate: self/g)).toHaveLength(1);
    expect(module).toContain("CBManager.authorization == .allowedAlways ? manager() : nil");
    // Its definition, allowedManager's, and `ask`'s with the box still to be answered: nowhere else.
    expect(module.match(/\bmanager\(\)/g)).toHaveLength(3);
    expect(module).toContain("case .notDetermined:\n        self.asking.append(answer)\n        _ = self.manager()");
  });
});

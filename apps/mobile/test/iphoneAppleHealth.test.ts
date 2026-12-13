// Apple Health on an iPhone (ROADMAP Stage 5 41f-i), held to the app's own code from this side. The Swift is compiled and
// checked on GitHub's Mac (modules/apple-health/check/ios, and the app's build); here, what links it to the app: the same
// kinds and events by the same numbers as the rules, every function the app calls, the very fields the app reads, only
// the kinds of information the app says it reads, Apple's permission written into the app, and the check run before the
// app is built.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APPLE_EVENTS, APPLE_KINDS, APPLE_MOST, phoneAppleWholeSchema, phoneAppleWorkoutSchema } from "@app/shared";
import { IPHONE_ASKS, configFor, copyFor, storeConfig } from "../app.config";

const here = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(here, path), "utf8");
const check = read("modules/apple-health/check/ios/main.swift");
const module = read("modules/apple-health/ios/AppleHealthModule.swift");
const wrapper = read("src/watch/appleHealthNative.ts");
const workflow = read("../../.github/workflows/iphone.yml");

/** The Mac check's table: each `("name", .name, 37),` line of the list that begins with `let <list>:`. */
function swiftTable(list: string): Record<string, number> {
  const body = check.split(`let ${list}:`)[1]?.split("\n]")[0] ?? "";
  const out: Record<string, number> = {};
  for (const m of body.matchAll(/\("(\w+)", \.(\w+), (\d+)\),/g)) {
    expect(m[1], "the name said and the name compiled are one").toBe(m[2]);
    out[m[1] ?? ""] = Number(m[3]);
  }
  return out;
}

describe("the Mac's check and the app's rules", () => {
  it("name every workout kind alike, by the same number", () => {
    expect(swiftTable("kinds")).toEqual({ ...APPLE_KINDS });
  });

  it("name every workout event alike, by the same number", () => {
    expect(swiftTable("events")).toEqual({ ...APPLE_EVENTS });
  });

  it("runs before the app is built, handed every kind the iPhone SDK names", () => {
    const step = workflow.split("- name: Apple Health's numbers on iPhone")[1]?.split("- name:")[0] ?? "";
    expect(step).toMatch(/if: env\.CHECKS == 'true'/);
    expect(step).toMatch(/xcrun --sdk iphonesimulator --show-sdk-path/);
    expect(step).toMatch(/HealthKit\.framework\/Headers/);
    expect(step).toMatch(/swiftc -o "\$RUNNER_TEMP\/apple-health-check" check\/ios\/main\.swift/);
    expect(step).toMatch(/"\$RUNNER_TEMP\/apple-health-check" "\$RUNNER_TEMP\/apple-kinds\.txt"/);
    expect(workflow.indexOf("Apple Health's numbers on iPhone")).toBeLessThan(workflow.indexOf("- name: build for the simulator"));
  });
});

describe("the iPhone's own code and the app", () => {
  it("has every function the app calls, and no other", () => {
    const swift = [...module.matchAll(/^\s+(?:Async)?Function\("(\w+)"\)/gm)].map((m) => m[1]).sort();
    const called = [...(wrapper.split("export interface AppleNative {")[1]?.split("\n}")[0] ?? "").matchAll(/^\s+(\w+)\(/gm)].map((m) => m[1]).sort();
    expect(swift).toEqual(called);
    expect(swift).toEqual(["ask", "asked", "openHealth", "ownApp", "status", "workout", "workouts"]);
  });

  it("hands over the very fields the app reads, a workout's and a whole one's", () => {
    const header = module.split("static func header")[1]?.split("\n  }")[0] ?? "";
    const fields = [...header.matchAll(/^\s+"(\w+)":/gm)].map((m) => m[1]).sort();
    expect(fields).toEqual(Object.keys(phoneAppleWorkoutSchema.shape).sort());
    const whole = [...module.matchAll(/out\["(\w+)"\] =/g)].map((m) => m[1]);
    expect([...fields, ...whole].sort()).toEqual(Object.keys(phoneAppleWholeSchema.shape).sort());
  });

  it("asks Apple to read workouts, their routes, heart rate, distance on foot and active calories, and nothing else; it writes nothing", () => {
    const all = module.split("static let all: Set<HKObjectType> = [")[1]?.split("]")[0] ?? "";
    expect(all.split(",").map((s) => s.trim()).filter((s) => s !== "")).toEqual([
      "HKObjectType.workoutType()",
      "HKSeriesType.workoutRoute()",
      "HKQuantityType(.heartRate)",
      "HKQuantityType(.distanceWalkingRunning)",
      "HKQuantityType(.activeEnergyBurned)",
    ]);
    expect(module).not.toMatch(/\.save\(|HKWorkoutBuilder|toShare: AppleHealthReads|sleepAnalysis|heartRateVariability/);
    expect([...module.matchAll(/toShare: (\[\]|\w+)/g)].map((m) => m[1])).toEqual(["[]", "[]"]);
  });

  it("reads no more than the app takes", () => {
    const most = (name: string) => Number(new RegExp(`static let ${name} = ([\\d_]+)`).exec(module)?.[1]?.replaceAll("_", ""));
    expect([most("mostWorkouts"), most("mostPlaces"), most("mostReadings"), most("mostSpans")]).toEqual([APPLE_MOST.workouts, APPLE_MOST.places, APPLE_MOST.readings, APPLE_MOST.spans]);
  });

  it("never logs or prints what it reads", () => {
    expect(module).not.toMatch(/print\(|NSLog|os_log|Logger\(/);
  });
});

describe("Apple's permission is written into every build", () => {
  const copy = configFor(copyFor("feature2"));
  const store = storeConfig({ KWAZO_VERSION_CODE: "459876" }, ["com.kwazo.app"]);
  it.each([
    ["a folder's copy", copy],
    ["the store's", store],
  ])("%s: Apple Health read, with nothing to share, and its two sentences", (_name, config) => {
    expect(config.ios?.entitlements).toEqual({ "com.apple.developer.healthkit": true, "com.apple.developer.healthkit.access": [] });
    expect(config.ios?.infoPlist?.["NSHealthShareUsageDescription"]).toBe(IPHONE_ASKS.NSHealthShareUsageDescription);
    expect(config.ios?.infoPlist?.["NSHealthUpdateUsageDescription"]).toBe(IPHONE_ASKS.NSHealthUpdateUsageDescription);
  });
});

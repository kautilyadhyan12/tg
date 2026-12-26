// Apple Health on an iPhone (ROADMAP Stage 5 41f-i and 41f-ii), held to the app's own code from this side. The Swift is compiled and
// checked on GitHub's Mac (modules/apple-health/check/ios, and the app's build); here, what links it to the app: the same
// kinds and events by the same numbers as the rules, every function the app calls, the very fields the app reads, only
// the kinds of information the app says it reads, Apple's permission written into the app, and the check run before the
// app is built.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APPLE_EVENTS, APPLE_KINDS, APPLE_MOST, STEP_DAYS_READ, WEIGH_INS_READ_MOST, phoneAppleWeighInsSchema, phoneAppleWholeSchema, phoneAppleWorkoutSchema } from "@app/shared";
import { IPHONE_ASKS, configFor, copyFor, storeConfig } from "../app.config";
import { sdkKinds } from "../scripts/appleHealthKinds.mjs";
import { runName } from "../src/screens/running/runWords";

const here = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(here, path), "utf8");
const check = read("modules/apple-health/check/ios/main.swift");
const module = read("modules/apple-health/ios/AppleHealthModule.swift");
const rules = read("modules/apple-health/ios/AppleHealthReads.swift");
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

  // 41b-iii: Xcode 27's SDK names two kinds Apple closes to iPhone apps, which no app can name; its own lines, iOS 27.1's
  // HKWorkoutActivityType.h, and a header that names kinds twice and in its comments.
  it("are handed every kind the iPhone SDK lets an app name, never one Apple closes to iPhone apps", () => {
    const ios27 = [
      "    HKWorkoutActivityTypeTransition API_AVAILABLE(ios(16.0), watchos(9.0), macCatalyst(16.0), macos(13.0)) = 83,",
      "    HKWorkoutActivityTypeUnderwaterDiving API_AVAILABLE(ios(17.0), watchos(10.0), macCatalyst(17.0), macos(14.0)) = 84,",
      "    HKWorkoutActivityTypeRest API_UNAVAILABLE(ios, watchos, macCatalyst, macos) = 2998,",
      "    HKWorkoutActivityTypeGroup API_UNAVAILABLE(ios, watchos, macCatalyst, macos) = 2999,",
      "    HKWorkoutActivityTypeOther = 3000,",
    ].join("\r\n");
    const other = "// HKWorkoutActivityTypeTransition: between the parts of HKWorkoutActivityTypeSwimBikeRun\nHKWorkoutActivityTypeOther;";
    expect(sdkKinds([ios27, other])).toEqual([
      "HKWorkoutActivityTypeOther",
      "HKWorkoutActivityTypeSwimBikeRun",
      "HKWorkoutActivityTypeTransition",
      "HKWorkoutActivityTypeUnderwaterDiving",
    ]);
    expect(Object.keys(APPLE_KINDS)).not.toContain("rest");
    expect(Object.keys(APPLE_KINDS)).not.toContain("group");
  });

  it("name every workout event alike, by the same number", () => {
    expect(swiftTable("events")).toEqual({ ...APPLE_EVENTS });
  });

  it("runs before the app is built, handed every kind the iPhone SDK names", () => {
    const step = workflow.split("- name: Apple Health's numbers on iPhone")[1]?.split("- name:")[0] ?? "";
    expect(step).toMatch(/if: env\.CHECKS == 'true'/);
    expect(step).toMatch(/xcrun --sdk iphonesimulator --show-sdk-path/);
    expect(step).toMatch(/HealthKit\.framework\/Headers/);
    expect(step).toMatch(/node \.\.\/\.\.\/scripts\/appleHealthKinds\.mjs "\$headers" > "\$RUNNER_TEMP\/apple-kinds\.txt"/);
    expect(step).toMatch(/swiftc -o "\$RUNNER_TEMP\/apple-health-check" ios\/AppleHealthReads\.swift ios\/BackupMark\.swift check\/ios\/main\.swift/);
    expect(step).toMatch(/"\$RUNNER_TEMP\/apple-health-check" "\$RUNNER_TEMP\/apple-kinds\.txt"/);
    expect(workflow.indexOf("Apple Health's numbers on iPhone")).toBeLessThan(workflow.indexOf("- name: build for the simulator"));
  });
});

describe("the iPhone's own code and the app", () => {
  it("has every function the app calls, and no other", () => {
    const swift = [...module.matchAll(/^\s+(?:Async)?Function\("(\w+)"\)/gm)].map((m) => m[1]).sort();
    const called = [...(wrapper.split("export interface AppleNative {")[1]?.split("\n}")[0] ?? "").matchAll(/^\s+(\w+)\(/gm)].map((m) => m[1]).sort();
    // One function is the files' own, not Apple Health's (`src/watch/backupNative.ts`, 40f).
    expect(swift).toEqual([...called, "keepOutOfBackup"].sort());
    expect(read("src/watch/backupNative.ts")).toContain("?.keepOutOfBackup?.(uri) === true");
    expect(swift).toEqual(["ask", "asked", "keepOutOfBackup", "openHealth", "ownApp", "status", "stepDays", "weighIns", "workout", "workouts"]);
  });

  it("hands over a weighing as the app reads it: six things, in the schema's order", () => {
    const row = rules.split("static func weighing")[1]?.split("\n  }")[0] ?? "";
    expect(row).toContain("return [sample.uuid.uuidString, epochMs(sample.startDate), kilograms(sample.quantity), source.source.bundleIdentifier, source.source.name, orNull(source.productType)]");
    const one = ["5E1C0A2B-0D9E-4F7A-8B6C-1D2E3F4A5B6C", 1_797_000_000_000, 80.01, "com.withings.wiScaleNG", "Health Mate", null];
    expect([phoneAppleWeighInsSchema.safeParse([one]).success, phoneAppleWeighInsSchema.safeParse([one.slice(0, 5)]).success]).toEqual([true, false]);
    // Kilograms, whatever the scale's app saved: the Mac checks pounds and stones (check/ios/main.swift).
    expect(rules).toContain("weight.doubleValue(for: .gramUnit(with: .kilo))");
    expect(check).toContain("176.4 lb is 80.01 kg");
    // Round one: the module's own rules for KWAZO's own weighings and the step days are the ones the Mac checks.
    expect(module).toContain(".filter { AppleHealthReads.fromOthers($0.sourceRevision.source.bundleIdentifier, own: own) }");
    expect(module).toContain("let calendar = AppleHealthReads.stepCalendar()");
    expect(module).not.toMatch(/Calendar\.current|dayCalendar\(/);
    expect(rules).toMatch(/static func stepCalendar\(\) -> Calendar \{\n\s+dayCalendar\(\.current\)\n\s+\}/);
    expect(check).toContain("a weighing KWAZO saved itself is passed over");
    expect(check).toContain("the step days are in the iPhone's own time zone");
  });

  it("hands over the very fields the app reads, a workout's and a whole one's", () => {
    const header = rules.split("static func header")[1]?.split("\n  }")[0] ?? "";
    const fields = [...header.matchAll(/^\s+"(\w+)":/gm)].map((m) => m[1]).sort();
    expect(fields).toEqual(Object.keys(phoneAppleWorkoutSchema.shape).sort());
    const whole = [...module.matchAll(/out\["(\w+)"\] =/g)].map((m) => m[1]);
    expect([...fields, ...whole].sort()).toEqual(Object.keys(phoneAppleWholeSchema.shape).sort());
  });

  it("asks Apple to read workouts, their routes, heart rate, distance on foot, active calories, steps and weight, and nothing else; it writes nothing", () => {
    const set = (name: string) => (rules.split(`static let ${name}: Set<HKObjectType> = [`)[1]?.split("]")[0] ?? "").split(",").map((s) => s.trim()).filter((s) => s !== "");
    expect(set("workouts")).toEqual([
      "HKObjectType.workoutType()",
      "HKSeriesType.workoutRoute()",
      "HKQuantityType(.heartRate)",
      "HKQuantityType(.distanceWalkingRunning)",
      "HKQuantityType(.activeEnergyBurned)",
    ]);
    // 41f-ii: each day's steps and the weighings, each asked about on its own at its own Allow.
    expect([set("steps"), set("weight")]).toEqual([["HKQuantityType(.stepCount)"], ["HKQuantityType(.bodyMass)"]]);
    expect(rules).toContain("static let all = workouts.union(steps).union(weight)");
    expect([...module.matchAll(/read: (\w+)\)/g)].map((m) => m[1])).toEqual(["kinds", "kinds"]);
    expect(module + rules).not.toMatch(/\.save\(|HKWorkoutBuilder|toShare: AppleHealthReads|sleepAnalysis|heartRateVariability/);
    expect([...module.matchAll(/toShare: (\[\]|\w+)/g)].map((m) => m[1])).toEqual(["[]", "[]"]);
  });

  it("reads no more than the app takes", () => {
    const most = (name: string) => Number(new RegExp(`static let ${name} = ([\\d_]+)`).exec(rules)?.[1]?.replaceAll("_", ""));
    expect([most("mostWorkouts"), most("mostPlaces"), most("mostReadings"), most("mostSpans")]).toEqual([APPLE_MOST.workouts, APPLE_MOST.places, APPLE_MOST.readings, APPLE_MOST.spans]);
    expect([most("mostStepDays"), most("mostWeighings")]).toEqual([STEP_DAYS_READ + 1, WEIGH_INS_READ_MOST]);
  });

  it("never logs or prints what it reads", () => {
    expect(module).not.toMatch(/print\(|NSLog|os_log|Logger\(/);
    expect(rules).not.toMatch(/print\(|NSLog|os_log|Logger\(/);
  });
});

describe("Apple's permission is written into every build", () => {
  const copy = configFor(copyFor("feature2"));
  const store = storeConfig({ KWAZO_VERSION_CODE: "459876" }, ["com.kwazo.app"]);
  it.each([
    ["a folder's copy", copy],
    ["the store's", store],
  ])("%s: Apple Health read, with nothing to share, and its two sentences", (_name, config) => {
    expect(config.ios?.entitlements).toEqual({
      "com.apple.developer.healthkit": true,
      "com.apple.developer.healthkit.access": [],
      "com.apple.developer.applesignin": ["Default"],
    });
    expect(config.ios?.infoPlist?.["NSHealthShareUsageDescription"]).toBe(IPHONE_ASKS.NSHealthShareUsageDescription);
    expect(config.ios?.infoPlist?.["NSHealthUpdateUsageDescription"]).toBe(IPHONE_ASKS.NSHealthUpdateUsageDescription);
  });
});

// Round one, L1: the walk waited for "Morning Run", the name a run with no title gets only when it began between 5 am and
// noon on the pretend iPhone's clock, so a walk at another hour failed. Its pattern must find the seeded run at every hour.
describe("the walk finds the run the helper saved, whatever hour the walk runs", () => {
  const flow = read("walk/flows/screens/33-apple-health.yaml");
  const pattern = /text: "(\(Morning[^"]*Health Seed\.\*)"/.exec(flow)?.[1] ?? "";
  it.each(Array.from({ length: 24 }, (_, hour) => hour))("a run begun at %i o'clock", (hour) => {
    const row = `${runName(new Date(2026, 11, 12, hour, 22))}, Sat 12 Dec · ${String(hour)}:22 · Health Seed, 3.07 miles, 29:30, pace 9:35 a mile`;
    expect(pattern).not.toBe("");
    expect(new RegExp(`^${pattern}$`).test(row)).toBe(true);
  });
});

// Round one: nothing checked that a locked iPhone's answer fails the whole read. The rule is the Mac's to run; here, that the
// module answers every failed read with a refusal, and the check holds Apple's locked answer as one.
describe("a read Apple Health could not finish is never sent half-read", () => {
  it("the module refuses the whole read where any part failed, and asks the rules which answers are failures", () => {
    expect(module).toMatch(/if parts\.failed \{\n\s+promise\.reject\(/);
    expect([...module.matchAll(/!AppleHealthReads\.nothingAllowed\(/g)].length).toBeGreaterThanOrEqual(4);
    expect(check).toMatch(/\("Apple Health locked with the iPhone", \.errorDatabaseInaccessible, false\)/);
  });
});

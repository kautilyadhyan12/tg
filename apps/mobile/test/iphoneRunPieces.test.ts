// The run's voice, motion and steps on an iPhone (ROADMAP Stage 5 41c), held to the app's own code from this side. The
// Swift is checked on GitHub's Mac (modules/run-motion/check/ios, modules/run-voice/check/ios); here, what links it to
// the app: the compass's holds give the beam the app works out, the shake check uses Auto-pause's own limits and its real
// iPhone seconds can catch the fault it is there for, and every function the app calls is in both phones' code.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { headingOf } from "../src/screens/running/compassHeading";
import { FEEL_MOVING_ABOVE, FEEL_STILL_BELOW } from "../src/screens/running/autoPause";
import { STEP_PAUSE_MS, tallyStep, type StepTally } from "../src/screens/running/indoorSteps";
import { RUN_MAX_ELAPSED_MS, phoneStepsSchema } from "@app/shared";

const here = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(here, path), "utf8");
const json = (path: string): unknown => JSON.parse(read(path));

describe("the worst thing: a runner on an iPhone taken for still", () => {
  const shakes = json("modules/run-motion/check/motionsense-seconds.json") as {
    readingsPerSecond: number;
    clips: { person: string; activity: string; g: number[]; sd: number[] }[];
  };

  it("the Mac's check judges with Auto-pause's own two limits", () => {
    const swift = read("modules/run-motion/check/ios/main.swift");
    expect(swift).toContain(`let feelStillBelow = ${String(FEEL_STILL_BELOW)}\n`);
    expect(swift).toContain(`let feelMovingAbove = ${String(FEEL_MOVING_ABOVE)}\n`);
  });

  it("its real iPhone seconds are 37i's numbers, worked out again here from the readings", () => {
    const per = shakes.readingsPerSecond;
    for (const clip of shakes.clips) {
      clip.sd.forEach((sd, s) => {
        const sizes: number[] = [];
        for (let i = s * per; i < (s + 1) * per; i++) {
          sizes.push(Math.hypot(clip.g[i * 3] ?? NaN, clip.g[i * 3 + 1] ?? NaN, clip.g[i * 3 + 2] ?? NaN) * 9.80665);
        }
        const mean = sizes.reduce((a, b) => a + b, 0) / per;
        const own = Math.sqrt(sizes.reduce((a, b) => a + (b - mean) ** 2, 0) / per);
        expect(Math.abs(own - sd)).toBeLessThan(1e-9);
      });
    }
  });

  it("can catch the fault: read as g, not m/s², a walk would feel still, and so be paused", () => {
    const walks = shakes.clips.filter((c) => c.activity === "walking");
    expect(walks).toHaveLength(6);
    const asG = walks.flatMap((c) => c.sd.map((sd) => sd / 9.80665));
    expect(asG.every((sd) => sd < FEEL_MOVING_ABOVE)).toBe(true);
    expect(asG.filter((sd) => sd < FEEL_STILL_BELOW).length).toBeGreaterThan(asG.length / 2);
  });
});

describe("the compass's holds", () => {
  const { holds } = json("modules/run-motion/check/compass-holds.json") as { holds: { name: string; r: number[]; beam: number }[] };
  const gap = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

  it.each(holds.map((h) => [h.name, h] as const))("%s: the beam the app works out", (_name, hold) => {
    const heading = headingOf({ r: hold.r, rotation: 0, declination: 0, accuracy: -1, status: 3 });
    expect(heading).not.toBeNull();
    expect(gap(heading?.deg ?? NaN, hold.beam)).toBeLessThan(1e-6);
  });

  it("an iPhone's gap to true north turns every beam by it", () => {
    for (const hold of holds) {
      const heading = headingOf({ r: hold.r, rotation: 0, declination: -2.5, accuracy: -1, status: 3 });
      expect(gap(heading?.deg ?? NaN, hold.beam - 2.5)).toBeLessThan(1e-6);
    }
  });

  it("how sure the beam is comes from the iPhone's calibration (no error estimate is handed over)", () => {
    const flat = holds[0]?.r ?? [];
    const sure = [0, 1, 2, 3].map((status) => headingOf({ r: flat, rotation: 0, declination: 0, accuracy: -1, status })?.sure);
    expect(sure).toEqual([0, 1, 2, 3]);
  });
});

/** The functions a native piece's description in the app names (`name(` or `name?(` at the start of a line). */
function named(path: string): string[] {
  const body = read(path).split(/export interface \w+Native \{/)[1]?.split(/\n\}/)[0] ?? "";
  return [...body.matchAll(/^ {2}(\w+)\??\(/gm)].map((m) => m[1] ?? "").filter((n) => n !== "addListener");
}

describe("every function the app calls is in both phones' code", () => {
  const pieces = [
    { app: "src/screens/running/runMotionNative.ts", ios: "modules/run-motion/ios/RunMotionModule.swift", android: "modules/run-motion/android/src/main/java/expo/modules/runmotion/RunMotionModule.kt" },
    { app: "src/screens/running/runVoiceNative.ts", ios: "modules/run-voice/ios/RunVoiceModule.swift", android: "modules/run-voice/android/src/main/java/expo/modules/runvoice/RunVoiceModule.kt" },
  ];

  it.each(pieces.map((p) => [p.app, p] as const))("%s", (_app, piece) => {
    const names = named(piece.app);
    expect(names.length).toBeGreaterThan(5);
    const ios = read(piece.ios);
    const android = read(piece.android);
    for (const name of names) {
      // A definition's own line, never a name in a comment (round one).
      expect(ios, `${name} on an iPhone`).toMatch(new RegExp(`^\\s*(Async)?Function\\("${name}"\\)`, "m"));
      // The question for Motion & Fitness is an iPhone's alone: Android asks in the app's own code. So is whether the steps
      // of a sleep are in (41d): Android's counter goes on with the screen off through the run's service.
      if (name !== "stepsAsk" && name !== "stepsSettled") expect(android, `${name} on Android`).toMatch(new RegExp(`^\\s*(Async)?Function\\("${name}"\\)`, "m"));
    }
  });

  it("the compass's reading is sent under the name the app listens for", () => {
    expect(read("modules/run-motion/ios/RunMotionModule.swift")).toContain('Events("heading")');
    expect(read("modules/run-motion/ios/RunMotionModule.swift")).toContain('sendEvent("heading"');
  });

  it.each(["run-motion", "run-voice"])("%s is built into the iPhone app, its checks are not", (module) => {
    const config = json(`modules/${module}/expo-module.config.json`) as { platforms: string[]; apple?: { modules: string[] } };
    expect(config.platforms).toContain("apple");
    expect(config.apple?.modules).toHaveLength(1);
    const podspec = read(`modules/${module}/ios/${module === "run-motion" ? "RunMotion" : "RunVoice"}.podspec`);
    expect(podspec).toContain("s.source_files   = '*.swift'");
    expect(podspec).toContain(":ios => '16.4'");
  });

  it("the iPhone check compiles and runs both checks, with their fixtures, before it builds the app", () => {
    const workflow = read("../../.github/workflows/iphone.yml");
    const motion = workflow.indexOf("- name: the run's motion on iPhone");
    const voice = workflow.indexOf("- name: the run's voice on iPhone");
    const build = workflow.indexOf("- name: this machine");
    expect(motion).toBeGreaterThan(0);
    expect(voice).toBeGreaterThan(motion);
    expect(build).toBeGreaterThan(voice);
    expect(workflow).toContain('"$RUNNER_TEMP/run-motion-check" check/motionsense-seconds.json check/compass-holds.json check/locked-runs.json');
    expect(workflow).toContain("ios/StepTotals.swift ios/StepGaps.swift check/ios/main.swift");
    expect(workflow).toContain("ios/VoicePick.swift ios/LateLine.swift check/ios/main.swift");
    expect(workflow).toContain('"$RUNNER_TEMP/run-voice-check"');
  });
});

describe("an iPhone's step answers (round one's H1)", () => {
  /** The run's steps the app's own tallyStep makes of the totals one listener hands over. */
  const runSteps = (totals: number[]): number =>
    totals.reduce<StepTally>((tally, raw, i) => tallyStep(tally, raw, i === 0), { raw: null, steps: 0 }).steps;

  it("one answer of 0 among a treadmill start's would make the day's 9,000 steps the run's: why the iPhone lets a fall go", () => {
    expect(runSteps([9_000, 9_010, 9_020, 0, 9_030])).toBe(9_050);
    // What StepTotals keeps of the same answers (the Mac's check: "a total that falls once is let go").
    expect(runSteps([9_000, 9_010, 9_020, 9_030])).toBe(30);
    expect(read("modules/run-motion/check/ios/main.swift")).toContain("(4_000, 0), (5_000, 9_030)], &day) == [9_000, 9_010, 9_020, 9_030]");
  });

  it("the module hands the app only what StepTotals keeps, each listener's answers by its own number", () => {
    const module = read("modules/run-motion/ios/RunMotionModule.swift");
    expect(module).toContain(
      "for reading in readings where totals.keep(at: reading.at, total: reading.steps, asked: listener) {\n      waiting.add(at: reading.at, steps: reading.steps)",
    );
    expect(module.match(/waiting\.add\(/g)).toHaveLength(1);
    // Start, with the floor kept from the same moment; and stop. The last reading kept goes with them (41d).
    expect(module).toContain("let listener = totals.restart(floor: floor)");
    expect(module).toContain("gaps.restart(from: away)");
    expect(module.match(/totals\.restart\(/g)).toHaveLength(2);
    expect(module.match(/gaps\.restart\(/g)).toHaveLength(2);
  });

  it("counted from a moment kept until the run ends, never the start of the day (the re-check's Low)", () => {
    const module = read("modules/run-motion/ios/RunMotionModule.swift");
    expect(module).not.toContain("startOfDay");
    expect(module).toContain("let from = StepStart.from(kept: keptFrom, now: Date().timeIntervalSince1970)");
    const stop = module.slice(module.indexOf("  func stop() {\n    lock.lock()\n    defer { lock.unlock() }\n    timer?.cancel()"));
    expect(stop.slice(0, stop.indexOf("\n  }\n"))).toContain("UserDefaults.standard.removeObject(forKey: Steps.fromKey)");
  });
});

describe("true north on an iPhone (round one's H2)", () => {
  it("the compass's manager also reads where the phone is, and lets it go with the map", () => {
    const module = read("modules/run-motion/ios/RunMotionModule.swift");
    const start = module.slice(module.indexOf("private func startHeadings()"), module.indexOf("private func stopHeadings()"));
    const stop = module.slice(module.indexOf("private func stopHeadings()"), module.indexOf("func locationManager("));
    expect(start).toContain("manager.startUpdatingHeading()");
    expect(start).toContain("manager.startUpdatingLocation()");
    expect(stop).toContain("headings?.stopUpdatingHeading()");
    expect(stop).toContain("headings?.stopUpdatingLocation()");
  });
});

describe("a locked iPhone's steps and lines (41d)", () => {
  const gaps = read("modules/run-motion/ios/StepGaps.swift");
  const number = (name: string): number => {
    const found = new RegExp(`static let ${name} = ([\\d_.]+)`).exec(gaps)?.[1];
    if (found === undefined) throw new Error(`${name} is not in StepGaps.swift`);
    return Number(found.replaceAll("_", ""));
  };
  const module = read("modules/run-motion/ios/RunMotionModule.swift");

  it("the marks of a sleep are closer than the app's stand, for as long as a run can last", () => {
    expect(number("everyMs")).toBeLessThan(STEP_PAUSE_MS);
    expect(RUN_MAX_ELAPSED_MS / number("mostReadings")).toBeLessThan(STEP_PAUSE_MS);
    expect(number("asleepAfterMs")).toBeGreaterThan(1000);
    // The fixture's maker writes its marks with the same rule (the Mac checks the readings themselves).
    const maker = read("tools/locked-runs-fixture.mjs");
    expect(maker).toContain(`const EVERY_MS = ${String(number("everyMs")).replace(/(\d)(\d{3})$/, "$1_$2")};`);
    expect(maker).toContain(`const MOST_READINGS = ${String(number("mostReadings")).replace(/(\d)(\d{3})$/, "$1_$2")};`);
    expect(maker).toContain(`const MOST_STEPS_PER_SECOND = ${String(number("mostStepsPerSecond"))};`);
  });

  it("a whole sleep's readings fit the module's queue, and the queue the app's own limit a take", () => {
    const waiting = Number(/private static let mostWaiting = ([\d_]+)/.exec(module)?.[1]?.replaceAll("_", "") ?? Number.NaN);
    expect(waiting).toBeGreaterThan(number("mostReadings"));
    const atTheLimit = Array.from({ length: waiting }, (_, i) => ({ at: i * 5000, steps: i }));
    expect(phoneStepsSchema.safeParse(atTheLimit).success).toBe(true);
  });

  it("the app is told when the steps of a sleep are in, under the name it asks for, and only an iPhone tells it", () => {
    expect(module).toMatch(/^\s*Function\("stepsSettled"\)/m);
    expect(read("src/screens/running/runMotionNative.ts")).toContain("stepsSettled?(): boolean;");
    expect(read("modules/run-motion/android/src/main/java/expo/modules/runmotion/RunMotionModule.kt")).not.toContain("stepsSettled");
    // The last reading kept, with its time, is what a reopened app fills the time away from (round one, H1).
    expect(module).toContain("UserDefaults.standard.set(last.at, forKey: Steps.lastAtKey)");
    expect(module.match(/removeObject\(forKey: Steps\.lastAtKey\)/g)).toHaveLength(2);
    // A stopped run's fill never clears a new run's (the re-check's L5).
    expect(module).toContain("guard listener == totals.listener else { return }\n      filling = false\n      hand(readings, listener: listener)");
  });

  it("a line the iPhone slept through is let go at the lateness the app says a step by what is left of it", () => {
    const late = Number(/static let mostLateSeconds = ([\d.]+)/.exec(read("modules/run-voice/ios/LateLine.swift"))?.[1]);
    const appLate = Number(/const LATE_LINE_MS = ([\d_]+);/.exec(read("src/screens/running/recorder.ts"))?.[1]?.replaceAll("_", ""));
    expect(late * 1000).toBe(appLate);
    expect(appLate).toBeGreaterThan(0);
    expect(read("modules/run-voice/ios/RunVoiceModule.swift")).toContain("guard LateLine.said(due: due, now: Date().timeIntervalSince1970) else { return }");
  });
});

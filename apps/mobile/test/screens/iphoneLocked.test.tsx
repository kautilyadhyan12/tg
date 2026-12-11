import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HEIGHT_UNKNOWN_CM } from "@app/shared";
import { finishRun, loadRun, movingMsOf, phoneRunFiles, resetRecorder, runNow, startRun, takeSteps, type LiveRun } from "../../src/screens/running/recorder";
import { indoorSumsAt } from "../../src/screens/running/runLive";
import { PAUSE_WORDS } from "../../src/screens/running/runVoice";

// An indoor run on an iPhone with the screen locked (ROADMAP Stage 5 41d). An indoor run asks for no location, so a locked
// iPhone stops the app, or closes it: no look, no step answer, until it is opened again. The worst thing first (41d's plan):
// a runner on a treadmill locks their iPhone for 25 minutes, and at unlock the run is wrong. What decides is the app's own
// recorder; what an iPhone hands it at unlock is StepGaps' (modules/run-motion/ios), and the readings below are exactly
// those GitHub's Mac makes the Swift reproduce from the iPhone's own count (check/locked-runs.json, check/ios/main.swift).

interface Motion {
  stepTo: (at: number, total: number) => void;
  reset: () => void;
  steps: { iphone: boolean; settled: boolean };
}
const motion = jest.requireMock<{ motion: Motion }>("../../src/screens/running/runMotionNative").motion;
const voice = jest.requireMock<{ voice: { said: string[] } }>("../../src/screens/running/runVoiceNative").voice;

interface LockedCase {
  name: string;
  said: string;
  from: [number, number];
  to: [number, number];
  readings: [number, number][];
}
const fixture = JSON.parse(readFileSync(join(__dirname, "..", "..", "modules", "run-motion", "check", "locked-runs.json"), "utf8")) as {
  cases: LockedCase[];
};
const caseNamed = (start: string): LockedCase => {
  const found = fixture.cases.find((c) => c.name.startsWith(start));
  if (found === undefined) throw new Error(`no locked run "${start}"`);
  return found;
};

const ME = "5f0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6b";
const RUN_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const FILES = ["run-now.json", "run-now.next.json", "run-now-steps-0.json", "run-now-steps-1.json", "run-now-steps-2.json", "run-settings.json"];

beforeEach(() => {
  for (const name of FILES) phoneRunFiles.remove(name);
  motion.reset();
  resetRecorder();
  voice.said = [];
});
afterEach(() => {
  resetRecorder();
});

/** Three steps a second, as the fixture's runs before the lock. */
const PER_SECOND = 3;
const ON_SCREEN_S = 60;
const LOCKED_S = 25 * 60;
const FIRST_TOTAL = 9000;

/** A minute on screen, three steps a second, the app looking each second; then the screen locked. When it locked, in ms. */
async function aMinuteOnScreen(t0: number): Promise<number> {
  await startRun(ME, RUN_ID, true, t0, null, { basis: { heightCm: HEIGHT_UNKNOWN_CM, factor: 1 }, stepsOff: false });
  motion.stepTo(t0, FIRST_TOTAL);
  await takeSteps(t0);
  for (let s = 1; s <= ON_SCREEN_S; s++) {
    motion.stepTo(t0 + s * 1000, FIRST_TOTAL + s * PER_SECOND);
    await takeSteps(t0 + s * 1000);
  }
  return t0 + ON_SCREEN_S * 1000;
}

/** The iPhone's readings of a locked run, as the Swift makes them, moved to this run's clock: the fixture's lock begins at
 *  its `from`, a minute after its counter's 9,000, as this run's does. */
function handOver(locked: LockedCase, lockedAt: number): void {
  for (const [at, steps] of locked.readings) motion.stepTo(lockedAt + (at - locked.from[0]), steps);
}

function sumsAt(endAt: number, t0: number): { run: LiveRun; steps: number; movingS: number } {
  const run = runNow();
  if (run === null) throw new Error("no run");
  const sums = indoorSumsAt(run, endAt - t0, 0, null);
  return { run, steps: sums.steps, movingS: sums.movingS };
}

/** Unlocked: the app looks before the iPhone's steps of the lock are in (they are being asked of it), then after. */
async function unlock(locked: LockedCase, lockedAt: number): Promise<number> {
  const unlockAt = lockedAt + LOCKED_S * 1000;
  motion.steps.settled = false;
  await takeSteps(unlockAt);
  await takeSteps(unlockAt + 250);
  // Nothing decided from a gap that is only the app's sleep (round one, H3).
  expect(runNow()?.phase).toBe("running");
  expect(voice.said).toEqual([]);
  handOver(locked, lockedAt);
  motion.steps.settled = true;
  await takeSteps(unlockAt + 500);
  await takeSteps(unlockAt + 1500);
  return unlockAt;
}

describe("a treadmill run on an iPhone locked for 25 minutes, then opened (41d)", () => {
  it("the locked minutes' steps in one reading at the unlock (an iPhone before 41d): the 25 minutes taken for a stand, their steps lost in it", async () => {
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlockAt = locked + LOCKED_S * 1000;
    motion.stepTo(unlockAt, FIRST_TOTAL + (ON_SCREEN_S + LOCKED_S) * PER_SECOND);
    await takeSteps(unlockAt);
    const { steps, movingS } = sumsAt(unlockAt + 1000, t0);
    // The fault the iPhone's readings are there for: the minute on screen and a stand's few seconds, never the 26 minutes
    // run, and the locked minutes' 4,500 steps fall inside the stand, none of the run's (measured: 405 of 4,680).
    expect(movingS).toBeLessThan(ON_SCREEN_S + 30);
    expect(steps).toBeLessThan(((ON_SCREEN_S + LOCKED_S) * PER_SECOND) / 2);
  });

  it.each([
    ["running all 25 minutes", 4680, ON_SCREEN_S + LOCKED_S],
    ["the iPhone's count coarser than the marks", 4680, ON_SCREEN_S + LOCKED_S],
    ["the iPhone answering for no mark", 4680, ON_SCREEN_S + LOCKED_S],
  ])("%s: every step is the run's, the locked minutes are moving time, no pause, nothing said at the unlock", async (name, walked, moving) => {
    motion.steps.iphone = true;
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlockAt = await unlock(caseNamed(name), locked);
    const { run, steps, movingS } = sumsAt(unlockAt + 1500, t0);
    expect(steps).toBe(walked);
    expect(movingS).toBeGreaterThanOrEqual(moving - 2);
    expect(movingS).toBeLessThanOrEqual(moving + 2);
    expect(run.phase).toBe("running");
    expect(run.pauses).toEqual([]);
    // No "Auto-paused. Run resumed.", and no kilometre passed while locked said late (round one, H3 and L1).
    expect(voice.said).toEqual([]);
    expect(Math.abs(movingMsOf(run, unlockAt + 1500) / 1000 - movingS)).toBeLessThanOrEqual(1);
  });

  it("10 minutes running, then 15 standing, all locked (round one, H2): the stand is Auto-pause's, its minutes not moving time", async () => {
    motion.steps.iphone = true;
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlockAt = await unlock(caseNamed("10 minutes running"), locked);
    const { run, steps, movingS } = sumsAt(unlockAt + 1500, t0);
    expect(steps).toBe((ON_SCREEN_S + 600) * PER_SECOND);
    // The minute on screen, the ten running and Auto-pause's ten seconds: never the 25 minutes.
    expect(movingS).toBeGreaterThanOrEqual(ON_SCREEN_S + 600 - 2);
    expect(movingS).toBeLessThanOrEqual(ON_SCREEN_S + 600 + 12);
    expect(run.phase).toBe("paused");
    expect(voice.said).not.toContain(PAUSE_WORDS.resumed);
  });

  it("the iPhone closed the app while locked (round one, H1): opened again, the run carries on with every step of the time away", async () => {
    motion.steps.iphone = true;
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    // The iPhone closes the app; the person unlocks 25 minutes later and opens it.
    resetRecorder();
    const unlockAt = locked + LOCKED_S * 1000;
    motion.steps.settled = false;
    await loadRun(unlockAt);
    expect(runNow()?.phase).toBe("running");
    await takeSteps(unlockAt + 250);
    expect(runNow()?.phase).toBe("running");
    handOver(caseNamed("running all 25 minutes"), locked);
    motion.steps.settled = true;
    await takeSteps(unlockAt + 500);
    await takeSteps(unlockAt + 1500);
    const { run, steps, movingS } = sumsAt(unlockAt + 1500, t0);
    expect(steps).toBe((ON_SCREEN_S + LOCKED_S) * PER_SECOND);
    expect(movingS).toBeGreaterThanOrEqual(ON_SCREEN_S + LOCKED_S - 2);
    expect(run.phase).toBe("running");
    expect(run.pauses).toEqual([]);
  });

  it("the same reopening on Android, whose counter does not answer for the time away: paused where the app last saw it (B1)", async () => {
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    resetRecorder();
    await loadRun(locked + LOCKED_S * 1000);
    expect(runNow()?.phase).toBe("paused");
  });

  it("Finish pressed straight after the unlock: the steps of the lock are waited for, and the summary has them", async () => {
    motion.steps.iphone = true;
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlockAt = locked + LOCKED_S * 1000;
    motion.steps.settled = false;
    // The iPhone's answer comes a few tenths of a second after Finish is pressed.
    setTimeout(() => {
      handOver(caseNamed("running all 25 minutes"), locked);
      motion.steps.settled = true;
    }, 300);
    const done = await finishRun(unlockAt);
    expect(done?.phase).toBe("finished");
    const { steps, movingS } = sumsAt(unlockAt, t0);
    expect(steps).toBe((ON_SCREEN_S + LOCKED_S) * PER_SECOND);
    expect(movingS).toBeGreaterThanOrEqual(ON_SCREEN_S + LOCKED_S - 2);
  });

  it("locked with no step taken (the phone put down): the 25 minutes are a stand, Auto-pause's", async () => {
    motion.steps.iphone = true;
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlockAt = locked + LOCKED_S * 1000;
    await takeSteps(unlockAt);
    await takeSteps(unlockAt + 1000);
    const { run, steps, movingS } = sumsAt(unlockAt + 1000, t0);
    expect(steps).toBe(ON_SCREEN_S * PER_SECOND);
    expect(movingS).toBeLessThanOrEqual(ON_SCREEN_S + 11);
    expect(run.phase).toBe("paused");
  });
});

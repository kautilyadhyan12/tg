import { HEIGHT_UNKNOWN_CM } from "@app/shared";
import { movingMsOf, phoneRunFiles, resetRecorder, runNow, startRun, takeSteps, type LiveRun } from "../../src/screens/running/recorder";
import { indoorSumsAt } from "../../src/screens/running/runLive";

// An indoor run on an iPhone with the screen locked (ROADMAP Stage 5 41d). An indoor run asks for no location, so a locked
// iPhone stops the app: no look, no step answer, until it is opened again. The worst thing first (41d's plan): a runner on a
// treadmill locks their iPhone for 25 minutes, and at unlock the run reads as 25 minutes standing, its time and pace wrong.
// What decides is the app's own recorder; what an iPhone hands it at unlock is StepGaps' (modules/run-motion/ios), whose
// shape GitHub's Mac checks (check/ios/main.swift) and whose numbers test/iphoneRunPieces.test.ts holds to the app's.

interface Motion {
  stepTo: (at: number, total: number) => void;
  reset: () => void;
}
const motion = jest.requireMock<{ motion: Motion }>("../../src/screens/running/runMotionNative").motion;

const ME = "5f0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6b";
const RUN_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const FILES = ["run-now.json", "run-now.next.json", "run-now-steps-0.json", "run-now-steps-1.json", "run-now-steps-2.json", "run-settings.json"];

beforeEach(() => {
  for (const name of FILES) phoneRunFiles.remove(name);
  motion.reset();
  resetRecorder();
});
afterEach(() => {
  resetRecorder();
});

/** Three steps a second. */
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

/** What an iPhone hands over after a sleep (StepGaps): the steps between the answer before and the one after it spread
 *  across the time between them, a reading every five seconds, the totals whole, the last the answer's own. */
function spread(from: number, fromTotal: number, to: number, toTotal: number): void {
  const parts = Math.ceil((to - from) / 5000);
  let made = fromTotal;
  for (let k = 1; k <= parts; k++) {
    const steps = k === parts ? toTotal : fromTotal + Math.floor(((toTotal - fromTotal) * k) / parts);
    if (steps > made) motion.stepTo(k === parts ? to : from + ((to - from) * k) / parts, steps);
    made = Math.max(made, steps);
  }
}

function sumsAtUnlock(unlock: number, t0: number): { run: LiveRun; steps: number; movingS: number } {
  const run = runNow();
  if (run === null) throw new Error("no run");
  const sums = indoorSumsAt(run, unlock - t0, 0, null);
  return { run, steps: sums.steps, movingS: sums.movingS };
}

const WALKED_STEPS = (ON_SCREEN_S + LOCKED_S) * PER_SECOND;

describe("a treadmill run on an iPhone locked for 25 minutes, then opened (41d)", () => {
  it("the locked minutes' steps in one reading at the unlock (an iPhone before 41d): the 25 minutes taken for a stand, their steps lost in it", async () => {
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlock = locked + LOCKED_S * 1000;
    motion.stepTo(unlock, FIRST_TOTAL + WALKED_STEPS);
    await takeSteps(unlock);
    const { steps, movingS } = sumsAtUnlock(unlock + 1000, t0);
    // The fault StepGaps is there for: the minute on screen and a stand's few seconds, never the 26 minutes run, and the
    // locked minutes' 4,500 steps fall inside the stand, none of the run's (measured: 405 of 4,680).
    expect(movingS).toBeLessThan(ON_SCREEN_S + 30);
    expect(steps).toBeLessThan(WALKED_STEPS / 2);
  });

  it.each([
    ["the iPhone's answer before the app's first look", true],
    ["the app's first look before the iPhone's answer (Auto-pause from ten seconds after the lock)", false],
  ])("spread across the time asleep, %s: every step is the run's, the locked minutes are moving time, no pause in them", async (_name, answerFirst) => {
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlock = locked + LOCKED_S * 1000;
    if (!answerFirst) await takeSteps(unlock);
    spread(locked, FIRST_TOTAL + ON_SCREEN_S * PER_SECOND, unlock, FIRST_TOTAL + WALKED_STEPS);
    await takeSteps(unlock + 250);
    await takeSteps(unlock + 1000);
    const { run, steps, movingS } = sumsAtUnlock(unlock + 1000, t0);
    expect(steps).toBe(WALKED_STEPS);
    expect(movingS).toBeGreaterThanOrEqual(ON_SCREEN_S + LOCKED_S - 2);
    expect(movingS).toBeLessThanOrEqual(ON_SCREEN_S + LOCKED_S + 2);
    expect(run.phase).toBe("running");
    expect(run.pauses).toEqual([]);
    // The clock reads what the summary will.
    expect(Math.abs(movingMsOf(run, unlock + 1000) / 1000 - movingS)).toBeLessThanOrEqual(1);
  });

  it("locked with no step taken (the phone put down): the 25 minutes are a stand, Auto-pause's", async () => {
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlock = locked + LOCKED_S * 1000;
    await takeSteps(unlock);
    await takeSteps(unlock + 1000);
    const { run, steps, movingS } = sumsAtUnlock(unlock + 1000, t0);
    expect(steps).toBe(ON_SCREEN_S * PER_SECOND);
    expect(movingS).toBeLessThanOrEqual(ON_SCREEN_S + 11);
    expect(run.phase).toBe("paused");
  });

  it("40 steps across the 25 minutes: all 40 are the run's, and it is mostly a stand", async () => {
    const t0 = Date.now();
    const locked = await aMinuteOnScreen(t0);
    const unlock = locked + LOCKED_S * 1000;
    spread(locked, FIRST_TOTAL + ON_SCREEN_S * PER_SECOND, unlock, FIRST_TOTAL + ON_SCREEN_S * PER_SECOND + 40);
    await takeSteps(unlock);
    await takeSteps(unlock + 1000);
    const { steps, movingS } = sumsAtUnlock(unlock + 1000, t0);
    expect(steps).toBe(ON_SCREEN_S * PER_SECOND + 40);
    expect(movingS).toBeLessThan(ON_SCREEN_S + LOCKED_S / 2);
  });
});

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { OPENFREEMAP, c25kParts, planWeekdayOf, runPlanOf, type RunPlanAnswers, type RunPlanResponse } from "@app/shared";
import { App } from "../../src/App";
import { chooseVoice, loadRun, movingMsOf, phoneRunFiles, resetRecorder, runNow, skipStep, startRun, takeLocations } from "../../src/screens/running/recorder";
import { guideOf, leftOf } from "../../src/screens/running/runGuide";
import { phoneToday } from "../../src/screens/running/RunPlanBox";
import { startProblemWords } from "../../src/screens/running/RunLayer";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens } from "../kit";

// Today's planned run with the voice (ROADMAP Stage 5 37d-ii), through the whole app. The worst thing
// first: a beginner told to keep running when the plan says walk. The lines of the steps the clock
// begins are handed to the phone's voice ahead (the stand-in keeps them in `voice.ahead`); a pause
// takes them back, Resume says what to do now, and the app opened again mid-run says it at once.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const voice = jest.requireMock<{ voice: { said: string[]; quieted: number; canSpeak: string; missing: boolean; ahead: { text: string; inMs: number }[]; warmed: number; handed: string[] } }>("../../src/screens/running/runVoiceNative").voice;
const location = jest.requireMock<{ state: Record<string, unknown> }>("expo-location").state;

/** Three days a week from today, a rest day between: today is a Couch to 5K day. */
const days = (): number[] => {
  const w = planWeekdayOf(phoneToday());
  return [w, w + 2, w + 4].map((d) => ((d - 1) % 7) + 1);
};
const BEGINNER = (): RunPlanAnswers => ({ doesRun: "start", jog: "none", days: days(), goal: "5k", weeklyM: null, longestM: null, race: null });

function server(answers: RunPlanAnswers) {
  const reply = (): RunPlanResponse => {
    const today = phoneToday();
    return { answers, plan: runPlanOf({ answers, startDay: today, raceDay: today, today, safeMode: false, runs: [] }), today, choice: "suggested", own: null, capM: null, gymChoice: null, gyms: [] };
  };
  return fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, RAVI) }),
    "/v1/geo/run-plan": () => ({ status: 200, body: reply() }),
    "/v1/geo/map": () => ({ status: 200, body: { map: OPENFREEMAP } }),
    "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs": () => ({ status: 200, body: { items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } } }),
  });
}

beforeEach(async () => {
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  Object.assign(location, { services: true, granted: true, canAskAgain: true, accuracy: "fine", asked: 0, started: [], running: false, acceptsTurnOn: true, refusesStart: false });
  for (const name of ["run-now.json", "run-now.next.json", "run-now-0.json", "run-now-1.json", "run-settings.json", "run-map.json"]) phoneRunFiles.remove(name);
  resetRecorder();
  Object.assign(voice, { said: [], quieted: 0, canSpeak: "ok", missing: false, ahead: [], warmed: 0, handed: [] });
  await Promise.resolve();
});

/** Points a second going north at `mps`, from `fromS` into the run, handed over at the last one's time. */
async function feed(fromS: number, seconds: number, mps: number): Promise<void> {
  const run = runNow();
  if (run === null) throw new Error("no run going");
  const locations = Array.from({ length: seconds }, (_, i) => ({
    timestamp: run.startedAt + (fromS + i) * 1000,
    coords: { latitude: 26.1445 + ((fromS + i) * mps) / 111_132, longitude: 91.7362, accuracy: 5, speed: mps },
  }));
  await act(() => takeLocations({ locations }, run.startedAt + (fromS + seconds - 1) * 1000));
}

async function openRunning(answers: RunPlanAnswers) {
  const s = server(answers);
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  return screen.findByTestId("run-plan-box");
}

describe("the worst thing: a beginner told to keep running when the plan says walk", () => {
  it("Start today's run: the warm-up is said at Go, every walk and run is handed to the phone's voice at the plan's second, and a pause takes them back", async () => {
    const box = await openRunning(BEGINNER());
    expect(within(box).getByText("Today’s run")).toBeTruthy();
    await fireEvent.press(within(box).getByRole("button", { name: "Start today’s run, with each step said" }));
    expect(await screen.findByText("Get ready")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start now" }));
    await waitFor(() => {
      expect(runNow()?.guide?.title).toBe("Run 1 · 28½ min");
    });
    expect(voice.said).toEqual(["Warm up with a brisk walk for 5 minutes."]);
    // Each line at its second from Go, within the few ms the press took.
    const at = voice.ahead.map((l) => [Math.round(l.inMs / 1000), l.text]);
    expect(at.slice(0, 3)).toEqual([
      [300, "Now run for 1 minute."],
      [360, "Now walk for 1 and a half minutes."],
      [450, "Now run for 1 minute."],
    ]);
    expect(at.filter(([, t]) => t === "Now walk for 1 and a half minutes.")).toHaveLength(7);
    expect(at.at(-1)).toEqual([1710, "Today's run is complete. Well done. To save it, pause, then press Finish."]);
    const card = await screen.findByTestId("run-guide");
    expect(within(card).getByText("Warm-up walk")).toBeTruthy();
    expect(within(card).getByText("Next: Run 1 min")).toBeTruthy();

    // Five minutes and a half in: the screen is on the first run, and no kilometre is said in Couch to 5K.
    await feed(0, 330, 3.5);
    await waitFor(() => {
      expect(within(screen.getByTestId("run-guide")).getByText("Run")).toBeTruthy();
    });
    expect(within(screen.getByTestId("run-guide")).getByText("Next: Walk 1½ min")).toBeTruthy();
    expect(voice.said.filter((l) => l.includes("kilometre"))).toEqual([]);

    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => {
      expect(voice.said.at(-1)).toBe("Run paused.");
    });
    expect(voice.ahead).toEqual([]);
    await fireEvent.press(await screen.findByRole("button", { name: "Resume" }));
    await waitFor(() => {
      expect(voice.said.at(-2)).toBe("Run resumed.");
    });
    expect(voice.said.at(-1)).toMatch(/^Now run\. \d+ seconds left\.$/);
    expect(voice.ahead[0]?.text).toBe("Now walk for 1 and a half minutes.");
  });

  it("START alone records a run of one's own, with the footprints; today's run is started from the plan box only (Kd, 2026-11-11)", async () => {
    await openRunning(BEGINNER());
    // One Start today's run, in the plan box; nothing beside START.
    expect(screen.getAllByRole("button", { name: "Start today’s run, with each step said" })).toHaveLength(1);
    expect(within(screen.getByTestId("run-plan-box")).getAllByRole("button", { name: "Start today’s run, with each step said" })).toHaveLength(1);
    // "Today's run" only as the plan box's own label, never a button beside START.
    expect(screen.getAllByText("Today’s run")).toHaveLength(within(screen.getByTestId("run-plan-box")).getAllByText("Today’s run").length);
    await fireEvent.press(screen.getByRole("button", { name: "Start run" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
    await waitFor(() => {
      expect(runNow()?.phase).toBe("running");
    });
    expect(runNow()?.guide).toBeNull();
  });

  it("location off: the plan box's button says so under the box, START above START, never both", async () => {
    Object.assign(location, { services: false });
    await openRunning(BEGINNER());
    await fireEvent.press(within(screen.getByTestId("run-plan-box")).getByRole("button", { name: "Start today’s run, with each step said" }));
    // The phone's own words for it (an iPhone's since 41d): where they are said is what this checks.
    const off = startProblemWords("off");
    const under = await screen.findByTestId("problem-under-plan");
    expect(within(under).getByText(off)).toBeTruthy();
    expect(screen.getAllByText(off)).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => {
      expect(screen.queryByTestId("problem-under-plan")).toBeNull();
    });
    expect(screen.getAllByText(off)).toHaveLength(1);
  });

  it("Android refusing today's run after 3, 2, 1: said under the plan box, not above START, and Start again starts today's run (37h)", async () => {
    location.refusesStart = true;
    await openRunning(BEGINNER());
    await fireEvent.press(within(screen.getByTestId("run-plan-box")).getByRole("button", { name: "Start today’s run, with each step said" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
    const under = await screen.findByTestId("problem-under-plan");
    expect(within(under).getByText("Your run couldn't start. Try again.")).toBeTruthy();
    expect(screen.getAllByText("Your run couldn't start. Try again.")).toHaveLength(1);
    expect(runNow()).toBeNull();
    await fireEvent.press(within(under).getByRole("button", { name: "Start again" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
    await waitFor(() => {
      expect(runNow()?.phase).toBe("running");
    });
    expect(runNow()?.guide).not.toBeNull();
  });

  it("Auto-pause at a crossing: nothing is said ahead while stopped, and moving again says what is left", async () => {
    await startRun(RAVI.id, "4a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    await feed(0, 200, 1.6);
    expect(voice.ahead[0]?.text).toBe("Now run for 1 minute.");
    await feed(200, 30, 0);
    expect(runNow()?.phase).toBe("paused");
    expect(voice.said.at(-1)).toBe("Auto-paused.");
    expect(voice.ahead).toEqual([]);
    await feed(230, 10, 1.6);
    expect(runNow()?.phase).toBe("running");
    expect(voice.said).toContain("Run resumed.");
    expect(voice.said.at(-1)).toMatch(/^Now walk\. \d+ seconds? left\.$|^Now walk\. 1 minute( \d+ seconds?)? left\.$/);
    expect(voice.ahead[0]?.text).toBe("Now run for 1 minute.");
  });

  it("standing in the first seconds after Go, then moving off: nothing is said, not even what is left of the warm-up (the second running hunt, C5)", async () => {
    await startRun(RAVI.id, "4a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    await feed(0, 25, 0);
    expect(runNow()?.phase).toBe("paused");
    const before = voice.said.length;
    await feed(25, 15, 1.6);
    expect(runNow()?.phase).toBe("running");
    expect(voice.said.slice(before)).toEqual([]);
    // The steps ahead are handed to the voice as ever.
    expect(voice.ahead[0]?.text).toBe("Now run for 1 minute.");
  });

  it("the time left the card shows for a step never grows back at an Auto-pause: it reads the screen's own clock (37k, round one, L2)", async () => {
    const box = await openRunning(BEGINNER());
    await fireEvent.press(within(box).getByRole("button", { name: "Start today’s run, with each step said" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
    await waitFor(() => {
      expect(runNow()?.guide).not.toBeNull();
    });
    /** The seconds the card says are left of the step, "4:20 left". */
    const shown = (): number => {
      const words = within(screen.getByTestId("run-guide")).getByText(/^\d+:\d\d left$/);
      const text = words.children.filter((c): c is string => typeof c === "string").join("");
      const m = /^(\d+):(\d\d)/.exec(text);
      return m === null ? -1 : Number(m[1]) * 60 + Number(m[2]);
    };
    await feed(0, 100, 1.6);
    const lefts = [shown()];
    // Standing from 100 s, a point a second: the place dates the Auto-pause back 8 s.
    for (let s = 100; s < 130; s++) {
      await feed(s, 1, 0);
      lefts.push(shown());
    }
    expect(runNow()?.phase).toBe("paused");
    expect(lefts[0]).toBeGreaterThan(0);
    expect(lefts.every((l, i) => i === 0 || l <= (lefts[i - 1] ?? Infinity))).toBe(true);
  });

  it("Skip step while standing, then an Auto-pause dated back before the press: the step is never longer than itself, and the skipped one never comes back (37d-iii-a)", async () => {
    await startRun(RAVI.id, "5a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    await feed(0, 100, 1.6);
    // Still from 100 s; Skip step pressed at 105 s, before Auto-pause has judged the stop.
    await feed(100, 5, 0);
    const startedAt = runNow()?.startedAt ?? 0;
    await act(() => skipStep(startedAt + 105_000));
    expect(runNow()?.guide?.at.index).toBe(1);
    expect(voice.said.at(-1)).toBe("Now run for 1 minute.");
    // Still on: the Auto-pause is dated back to the first still point, before the press.
    await feed(105, 25, 0);
    const run = runNow();
    if (run === null || run.guide === null) throw new Error("no guided run");
    expect(run.phase).toBe("paused");
    expect(run.guide.at.index).toBe(1);
    const moving = movingMsOf(run, startedAt + 130_000);
    expect(run.guide.at.fromMs).toBeLessThanOrEqual(moving);
    expect(leftOf(run.guide, moving, 0)).toEqual({ kind: "s", amount: 60 });
    // Moving again: what is left is the run's whole minute, never more.
    await feed(130, 3, 1.6);
    expect(runNow()?.phase).toBe("running");
    expect(voice.said.at(-1)).toMatch(/^Now run\. (1 minute|5\d seconds) left\.$/);
  });

  it("Skip step during an Auto-pause that came just after a step began: the step skipped is the one on the clock (the hunt's D6)", async () => {
    await startRun(RAVI.id, "6a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    await feed(0, 290, 1.6);
    expect(runNow()?.guide?.at.index).toBe(0);
    // One late batch: walking on past 300 s, where the clock began the first run, then standing.
    const run = runNow();
    if (run === null) throw new Error("no run going");
    const locations = Array.from({ length: 45 }, (_, i) => {
      const s = 290 + i;
      const moved = Math.min(s, 306) * 1.6;
      return { timestamp: run.startedAt + s * 1000, coords: { latitude: 26.1445 + moved / 111_132, longitude: 91.7362, accuracy: 5, speed: s < 306 ? 1.6 : 0 } };
    });
    await act(() => takeLocations({ locations }, run.startedAt + 334_000));
    expect(runNow()?.phase).toBe("paused");
    await act(() => skipStep(run.startedAt + 335_000));
    // The run had begun at 300 s: Skip step skips it, and the walk after it begins.
    expect(runNow()?.guide?.at.index).toBe(2);
    expect(voice.said.at(-1)).toBe("Now walk for 1 and a half minutes.");
  });

  it("after a timed recovery jog, a late batch of points: the next repeat counts from where the clock ended the jog (the hunt's D5, through the recorder)", async () => {
    await startRun(RAVI.id, "7b1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "fast", m: 9000, reps: { count: 3, m: 800, restS: 90 } }, "t"));
    // 3 m/s: the warm-up of 1,500 m and the first 800 m by about 767 s; the jog of 90 s ends near 857 s.
    await feed(0, 850, 3);
    expect(runNow()?.guide?.at.index).toBe(2);
    const jogFrom = runNow()?.guide?.at.fromMs ?? 0;
    // The next 20 s handed over at once, as Android does with the screen off.
    await feed(850, 20, 3);
    const run = runNow();
    if (run === null || run.guide === null) throw new Error("no guided run");
    expect(run.guide.at.index).toBe(3);
    expect(run.guide.at.fromMs).toBe(jogFrom + 90_000);
    const atEnd = run.guide.at.fromMs / 1000;
    // From the jog's end, about 3 m a second of the clock, never from the last point 869 s in.
    expect(run.guide.at.fromM).toBeGreaterThan(atEnd * 3 - 15);
    expect(run.guide.at.fromM).toBeLessThan(869 * 3 - 15);
  });

  it("stopped just as a run began: the Auto-pause starts before it, so the run begins again after the pause", async () => {
    await startRun(RAVI.id, "3a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    await feed(0, 297, 1.6);
    // Still from 297 s, a point a second: the clock begins the first run at 300 s, then the Auto-pause is dated 297 s.
    for (let t = 297; t < 312; t++) await feed(t, 1, 0);
    const paused = runNow();
    if (paused === null || paused.guide === null) throw new Error("no guided run");
    expect(paused.phase).toBe("paused");
    // The run begins again where the clock stopped, so once the person moves on it is never shorter than itself.
    const stopped = movingMsOf(paused, paused.startedAt + 312_000);
    expect(paused.guide.at.index).toBe(1);
    expect(paused.guide.at.fromMs).toBe(stopped);
    // Moving again: the whole minute is still to run.
    let s = 312;
    while (runNow()?.phase !== "running" && s < 360) {
      await feed(s, 1, 1.6);
      s += 1;
    }
    const run = runNow();
    if (run === null || run.guide === null) throw new Error("no run going");
    expect(run.guide.at.index).toBe(1);
    expect(run.guide.at.fromMs).toBe(stopped);
    expect(voice.said.slice(-2)).toEqual(["Run resumed.", expect.stringMatching(/^Now run\. (5\d seconds|1 minute) left\.$/)]);
  });

  it("stopped just as a run began, the points handed over late in one batch: the run still begins again after the pause (the second running hunt, C3)", async () => {
    await startRun(RAVI.id, "3b1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    await feed(0, 297, 1.6);
    // Still from 297 s, the next 30 s handed over at once (the screen off): the look that moved the guide to the run at
    // 300 s never came while the person stood. Before, the run was timed from 300 s, and at 5:26 they heard
    // "Now run. 34 seconds left."
    await feed(297, 30, 0);
    const paused = runNow();
    if (paused === null || paused.guide === null) throw new Error("no guided run");
    expect(paused.phase).toBe("paused");
    const stopped = movingMsOf(paused, paused.startedAt + 327_000);
    expect(paused.guide.at.index).toBe(1);
    expect(paused.guide.at.fromMs).toBe(stopped);
    let s = 327;
    while (runNow()?.phase !== "running" && s < 360) {
      await feed(s, 1, 1.6);
      s += 1;
    }
    const run = runNow();
    if (run === null || run.guide === null) throw new Error("no run going");
    expect(run.guide.at.fromMs).toBe(stopped);
    expect(voice.said.slice(-2)).toEqual(["Run resumed.", expect.stringMatching(/^Now run\. (5\d seconds|1 minute) left\.$/)]);
  });

  it("the voice switched off mid-run: nothing is left to be said ahead", async () => {
    await startRun(RAVI.id, "2a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", false, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    expect(voice.handed.length).toBeGreaterThan(0);
    await act(() => chooseVoice(false));
    expect(voice.handed).toEqual([]);
  });

  it("the app opened again mid-run, after a walk began: it says walk now with what is left, and hands over the rest", async () => {
    // Go was 400 s ago; the first run ended at 360 s, and nobody said the walk.
    await startRun(RAVI.id, "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", true, Date.now() - 400_000, guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    resetRecorder();
    Object.assign(voice, { said: [], ahead: [] });
    const back = await loadRun();
    expect(back?.guide?.at.index).toBe(2);
    expect(voice.said).toHaveLength(1);
    expect(voice.said[0]).toMatch(/^Now walk\. (49|50) seconds left\.$/);
    expect(voice.ahead[0]?.text).toBe("Now run for 1 minute.");
    expect(Math.round((voice.ahead[0]?.inMs ?? 0) / 1000)).toBeGreaterThanOrEqual(49);
    expect(Math.round((voice.ahead[0]?.inMs ?? 0) / 1000)).toBeLessThanOrEqual(50);
  });
});

describe("the phone's voice made ready, so Run paused is said at once (Kd: late on a run of one's own)", () => {
  it("at Go of a run with no plan, and again each minute it goes on", async () => {
    await startRun(RAVI.id, "5a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", false, Date.now());
    expect(voice.said).toEqual([]);
    expect(voice.warmed).toBe(1);
    await feed(0, 50, 3);
    expect(voice.warmed).toBe(1);
    await feed(50, 20, 3);
    expect(voice.warmed).toBe(2);
  });
});

describe("a run kept on the phone before this app version", () => {
  it("has no guide saved with it: it is read back as a run that is not the plan's, and says nothing new", async () => {
    await phoneRunFiles.write(
      "run-now.json",
      JSON.stringify({ runId: "9a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", userId: RAVI.id, startedAt: Date.now() - 60_000, phase: "running", pausedByPerson: false, autoPause: true, pauses: [], finishedMs: null, files: 0 }),
    );
    const back = await loadRun();
    expect(back?.runId).toBe("9a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b");
    expect(back?.guide).toBeNull();
    expect(voice.said).toEqual([]);
    expect(voice.ahead).toEqual([]);
  });
});

describe("a runner's planned run", () => {
  it("an easy run says its distance at Go, and when the points reach it says the run is complete", async () => {
    await startRun(RAVI.id, "7a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", false, Date.now(), guideOf({ kind: "easy", m: 1000, reps: null }, "Easy run · 1 km"));
    expect(voice.said).toEqual(["Today's run: 1 kilometre at an easy pace."]);
    // An easy run has nothing by the clock: nothing handed over.
    expect(voice.ahead).toEqual([]);
    await feed(0, 200, 3);
    expect(voice.said.filter((l) => l.includes("complete"))).toEqual([]);
    await feed(200, 200, 3);
    // The kilometre voice says the kilometre; the guide says it is complete, once, and no distance again.
    expect(voice.said.filter((l) => l.includes("complete"))).toEqual(["Today's run is complete. Well done. To save it, pause, then press Finish."]);
    expect(voice.said.filter((l) => /^1 kilometre/.test(l))).toHaveLength(1);
    expect(runNow()?.guide?.at.index).toBe(1);
  });

  it("a tempo run: the repeat said when its warm-up distance is reached, and the jog after it handed over by the clock", async () => {
    await startRun(RAVI.id, "8a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", false, Date.now(), guideOf({ kind: "steady", m: 6000, reps: { count: 2, m: 1000, restS: 60 } }, "Tempo run · 6 km"));
    expect(voice.said).toEqual(["Warm up with easy running for 1.5 kilometres."]);
    // A point a second as each distance is reached, so each line is said as it is reached.
    await feed(0, 490, 3);
    for (let s = 490; s < 520; s++) await feed(s, 1, 3);
    expect(voice.said).toContain("Repeat 1 of 2. Run 1 kilometre at tempo pace.");
    await feed(520, 300, 3);
    for (let s = 820; s < 860; s++) await feed(s, 1, 3);
    expect(voice.said).toContain("Jog easy for 1 minute to recover.");
    expect(voice.ahead.map((l) => l.text)).toEqual(["Repeat 2 of 2. Run 1 kilometre at tempo pace."]);
  });

  it("a distance reached in a batch handed over late: the line says what is left of the next step, never its whole length (the second running hunt, C4)", async () => {
    await startRun(RAVI.id, "8b1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", false, Date.now(), guideOf({ kind: "steady", m: 6000, reps: { count: 2, m: 1000, restS: 60 } }, "Tempo run · 6 km"));
    // The warm-up's 1.5 km is reached near 500 s; the points come at 519 s, all at once.
    await feed(0, 520, 3);
    expect(voice.said).not.toContain("Repeat 1 of 2. Run 1 kilometre at tempo pace.");
    expect(voice.said.at(-1)).toMatch(/^Tempo 1 of 2\. 9\d\d metres left\.$/);
    // The tempo's 1 km reached near 833 s, the points at 859 s: the jog's time left, as the card shows it.
    await feed(520, 340, 3);
    expect(voice.said).not.toContain("Jog easy for 1 minute to recover.");
    expect(voice.said.at(-1)).toMatch(/^Recovery jog\. [23]\d seconds left\.$/);
    // Said in time, the line is the step's own, as before.
    expect(voice.ahead.map((l) => l.text)).toEqual(["Repeat 2 of 2. Run 1 kilometre at tempo pace."]);
  });
});

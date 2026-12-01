import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { OPENFREEMAP, memberGymWeek, planDayPlus, planWeekdayOf, type GymRunDay, type GymRunWeeks, type MyGymRunPlan, type RunPlanResponse } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles, resetRecorder, runNow } from "../../src/screens/running/recorder";
import { phoneToday } from "../../src/screens/running/RunPlanBox";
import { SAFE_MODE_WORDS } from "../../src/screens/running/RunRecommended";
import { OVER_LINE, mondayWords } from "../../src/screens/running/gymRunWords";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply } from "../kit";

// A gym's run plan on the phone (ROADMAP Stage 5 37w), through the whole app: the gym's name between
// Suggested and My plan on the Dashboard's Running tab and the Running page, by who wrote it; this week of
// the plan with each run's effort and the coach's note; today's run started with each step said, repeats
// by time too; before week 1, after the last week, and a gym that gave none. The worst thing first: a run
// from a gym's plan shown, or started, in Safe mode.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const location = jest.requireMock<{ state: Record<string, unknown> }>("expo-location").state;
const voice = jest.requireMock<{ voice: { said: string[]; quieted: number; canSpeak: string; missing: boolean; ahead: { text: string; inMs: number }[]; warmed: number; handed: string[] } }>("../../src/screens/running/runVoiceNative").voice;
const GO_RUNNING = "Go to Running to start today’s run";
const START_TODAY = "Start today’s run, with each step said";
const GYM = "aaaaaaaa-0000-4000-8000-0000000000aa";
const PLAN = "bbbbbbbb-0000-4000-8000-0000000000bb";
const GYM_NAME = "Northside 3182";
const NOTE = "Start the first one slower than you want to.";

const INTERVALS: GymRunDay = { kind: "fast", warmS: 600, reps: { count: 6, each: { s: 120 }, restS: 90 }, coolS: 600, effort: "hard", note: NOTE };
const LONG: GymRunDay = { kind: "long", go: { m: 10_000 }, effort: "easy", note: "Take water if it’s warm." };
/** Three weeks, each with intervals today and a long run three days from today. */
function weeks(): GymRunWeeks {
  const at = planWeekdayOf(phoneToday()) - 1;
  const week = Array.from({ length: 7 }, (_, i): GymRunDay => (i === at ? INTERVALS : i === (at + 3) % 7 ? LONG : { kind: "rest" }));
  return [week, week, week];
}
const monday = (): string => planDayPlus(phoneToday(), 1 - planWeekdayOf(phoneToday()));

type Where = "during" | "before" | "finished" | "none" | "missed";
function gymServer(start: { where?: Where; pick?: "gym" | "suggested" | "mine" | null; safe?: boolean; capM?: number | null; gymsInSafeMode?: boolean }) {
  const state = { where: start.where ?? "during", pick: start.pick ?? null, safe: start.safe === true };
  const choicePuts: unknown[] = [];
  const gym = (): MyGymRunPlan => {
    const today = phoneToday();
    const startsOn = state.where === "before" ? planDayPlus(monday(), 7) : state.where === "finished" ? planDayPlus(monday(), -21) : planDayPlus(monday(), -7);
    // "missed": a week whose days have all gone by, the intervals run and the long run missed (round one's H2).
    const missedToday = planDayPlus(monday(), -1);
    const intervalsDay = planDayPlus(planDayPlus(monday(), -7), planWeekdayOf(today) - 1);
    const week = state.where === "missed"
      ? memberGymWeek({ weeks: weeks(), startsOn, today: missedToday, runs: [{ day: intervalsDay, distanceM: 6000, longestM: 6000, movingS: 2400, effort: null }], capM: null })
      : memberGymWeek({ weeks: weeks(), startsOn, today, runs: [], capM: start.capM ?? null });
    const plan = state.where === "none" ? null : { id: PLAN, name: "10K builder", writtenBy: "Maya Okafor", weeks: 3, startsOn, ...week };
    return { gymId: GYM, name: GYM_NAME, orgType: "gym", contact: { phone: null, email: "desk@northside.example" }, plan };
  };
  const reply = (): RunPlanResponse => {
    const today = phoneToday();
    if (state.safe) return { answers: null, plan: { kind: "none", why: "safe_mode" }, today, choice: "suggested", own: null, capM: null, gymChoice: start.gymsInSafeMode === true ? GYM : null, gyms: start.gymsInSafeMode === true ? [gym()] : [] };
    const onGym = state.pick === "gym" || (state.pick === null && state.where !== "none");
    return { answers: null, plan: null, today, choice: state.pick === "mine" ? "mine" : "suggested", own: null, capM: start.capM ?? null, gymChoice: onGym ? GYM : null, gyms: [gym()] };
  };
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, RAVI) }),
    "/v1/geo/run-plan": () => ({ status: 200, body: reply() }),
    "/v1/geo/run-plan/choice": (body): Reply => {
      choicePuts.push(body);
      state.pick = (body as { choice: "gym" | "suggested" | "mine" }).choice;
      return { status: 200, body: reply() };
    },
    "/v1/geo/map": () => ({ status: 200, body: { map: OPENFREEMAP } }),
    "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs": () => ({ status: 200, body: { items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } } }),
  });
  return { ask: server.ask, asked: server.asked, state, choicePuts };
}

beforeEach(async () => {
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  Object.assign(location, { services: true, granted: true, canAskAgain: true, accuracy: "fine", asked: 0, started: [], running: false, acceptsTurnOn: true, refusesStart: false });
  for (const name of ["run-now.json", "run-now.next.json", "run-now-0.json", "run-now-1.json", "run-settings.json", "run-map.json"]) phoneRunFiles.remove(name);
  resetRecorder();
  Object.assign(voice, { said: [], quieted: 0, canSpeak: "ok", missing: false, ahead: [], warmed: 0, handed: [] });
  await Promise.resolve();
});

/** The Dashboard, its Recommended box on Running. */
async function openDashboard(s: ReturnType<typeof gymServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
  await screen.findByRole("radio", { name: "Food" });
  await fireEvent.press(screen.getByRole("radio", { name: "Running" }));
  await waitFor(() => {
    const box = screen.getByTestId("recommended-box");
    expect(within(box).queryByLabelText("Whose run plan") ?? within(box).queryByText(SAFE_MODE_WORDS)).toBeTruthy();
  });
  return () => screen.getByTestId("recommended-box");
}

/** The Running page, through the Workout tab. */
async function openRunning(s: ReturnType<typeof gymServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  await screen.findByTestId("run-plan-box");
  return () => screen.getByTestId("run-plan-box");
}

const lit = (box: ReturnType<typeof screen.getByTestId>, name: string): boolean =>
  (within(box).getByRole("radio", { name }).props as { accessibilityState: { selected: boolean } }).accessibilityState.selected;

describe("the worst thing: a run from a gym's plan in Safe mode", () => {
  it("no run, no gym and no switch on the Dashboard or the Running page, even were the gym's plan sent; nothing to start", async () => {
    const s = gymServer({ safe: true, pick: "gym", gymsInSafeMode: true });
    const box = await openDashboard(s);
    expect(within(box()).getByText(SAFE_MODE_WORDS)).toBeTruthy();
    expect(within(box()).queryByLabelText("Whose run plan")).toBeNull();
    expect(within(box()).queryByText(/Northside|10K builder|Interval run|Today’s run/)).toBeNull();
    expect(within(box()).queryByRole("button", { name: GO_RUNNING })).toBeNull();
    await fireEvent.press(screen.getByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    const plan = await screen.findByTestId("run-plan-box");
    expect(within(plan).getByText(/No training plan until a professional has cleared you/)).toBeTruthy();
    expect(within(plan).queryByLabelText("Whose run plan")).toBeNull();
    expect(within(plan).queryByText(/Northside|10K builder|Interval run/)).toBeNull();
    expect(screen.queryByRole("button", { name: START_TODAY })).toBeNull();
  });
});

describe("the gym's plan picked", () => {
  it("the Dashboard: the gym between Suggested and My plan, who wrote it, today's run with its effort, Go to Running and See plan", async () => {
    const s = gymServer({ where: "during" });
    const box = await openDashboard(s);
    expect(within(box()).getAllByRole("radio").map((r) => (r.props as { accessibilityLabel: string }).accessibilityLabel).filter((l) => ["Suggested", GYM_NAME, "My plan"].includes(l))).toEqual(["Suggested", GYM_NAME, "My plan"]);
    expect(lit(box(), GYM_NAME)).toBe(true);
    expect(within(box()).getByText("10K builder")).toBeTruthy();
    expect(within(box()).getByText("By Maya Okafor · Week 2 of 3")).toBeTruthy();
    expect(within(box()).getByText("Today’s run")).toBeTruthy();
    expect(within(box()).getByText(/^Interval run · 6 × 2\smin$/)).toBeTruthy();
    expect(within(box()).getByLabelText("Hard effort: only a word or two")).toBeTruthy();
    expect(within(box()).getByRole("button", { name: GO_RUNNING })).toBeTruthy();

    await fireEvent.press(within(box()).getByRole("button", { name: `See ${GYM_NAME}’s run plan` }));
    expect(await screen.findByText("Week 2 of 3")).toBeTruthy();
    expect(screen.getByText(`10K builder · ${GYM_NAME}`)).toBeTruthy();
    expect(screen.getByText(`“${NOTE}”`)).toBeTruthy();
    expect(screen.getByText("Upcoming weeks")).toBeTruthy();
    expect(screen.getByText("Week 3")).toBeTruthy();
  });

  it("the Running page: today's run with its parts, its effort and the coach's note, started with each step said, repeats by time", async () => {
    const s = gymServer({ where: "during" });
    const box = await openRunning(s);
    expect(lit(box(), GYM_NAME)).toBe(true);
    expect(within(box()).getByText(/^10\smin warm-up, 6 × 2\smin with 1 min 30 s recovery, 10\smin cool-down$/)).toBeTruthy();
    expect(within(box()).getByLabelText("Hard effort: only a word or two")).toBeTruthy();
    expect(within(box()).getByText(`“${NOTE}”`)).toBeTruthy();
    expect(within(box()).getByText("Maya Okafor")).toBeTruthy();

    await fireEvent.press(within(box()).getByRole("button", { name: START_TODAY }));
    expect(await screen.findByText("Get ready")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start now" }));
    await waitFor(() => {
      expect(runNow()?.guide?.title).toMatch(/^Interval run · 6 × 2\smin$/);
    });
    expect(runNow()?.guide?.steps.slice(0, 3)).toEqual([
      { kind: "warm", until: { s: 600 }, rep: null },
      { kind: "fast", until: { s: 120 }, rep: [1, 6] },
      { kind: "recover", until: { s: 90 }, rep: [1, 6] },
    ]);
    expect(voice.said).toEqual(["Warm up with easy running for 10 minutes."]);
    const at = voice.ahead.map((l) => [Math.round(l.inMs / 1000), l.text]);
    expect(at.slice(0, 2)).toEqual([
      [600, "Repeat 1 of 6. Run 2 minutes at a hard effort."],
      [720, "Jog easy for 1 and a half minutes to recover."],
    ]);
    expect(at.at(-1)).toEqual([2370, "Today's run is complete. Well done. To save it, pause, then press Finish."]);
  });

  it("picking Suggested, then the gym again, is kept on the server, the gym named", async () => {
    const s = gymServer({ where: "during" });
    const box = await openRunning(s);
    await fireEvent.press(within(box()).getByRole("radio", { name: "Suggested" }));
    await waitFor(() => {
      expect(lit(box(), "Suggested")).toBe(true);
    });
    expect(within(box()).queryByText("10K builder")).toBeNull();
    await fireEvent.press(within(box()).getByRole("radio", { name: GYM_NAME }));
    expect(await within(box()).findByText("10K builder")).toBeTruthy();
    expect(s.choicePuts).toEqual([{ choice: "suggested" }, { choice: "gym", gymId: GYM }]);
    // Every read and pick says this app shows a gym's plan, so the server keeps the day it reached the member
    // (round one's N1): without it, week 1 would start a week later at every read and never begin.
    const calls = s.asked.filter((a) => a.path.startsWith("/v1/geo/run-plan"));
    expect(calls.map((a) => `${a.method} ${a.path}`)).toEqual(expect.arrayContaining(["GET /v1/geo/run-plan", "PUT /v1/geo/run-plan/choice"]));
    expect(calls.filter((a) => a.search !== "?gyms=1")).toEqual([]);
  });

  it("a run past the member's own 10 % line says so beside it, and is never changed", async () => {
    const s = gymServer({ where: "during", capM: 5500 });
    const box = await openRunning(s);
    await fireEvent.press(within(box()).getByRole("button", { name: `See ${GYM_NAME}’s run plan` }));
    expect(await screen.findByText("Week 2 of 3")).toBeTruthy();
    expect(screen.getAllByText(OVER_LINE)).toHaveLength(1);
    expect(screen.getByText("Long run · 10 km")).toBeTruthy();
  });
});

describe("before week 1, after the last week, and a gym that gave none", () => {
  it("before week 1: when it starts and week 1's first run, See week 1; nothing to start yet", async () => {
    const s = gymServer({ where: "before" });
    const box = await openRunning(s);
    expect(within(box()).getByText(`Starts ${mondayWords(planDayPlus(monday(), 7))}`)).toBeTruthy();
    expect(within(box()).getByText("By Maya Okafor · 3 weeks")).toBeTruthy();
    expect(within(box()).getByText(/^Week 1 has 2 runs\. The first is on /)).toBeTruthy();
    expect(within(box()).queryByRole("button", { name: START_TODAY })).toBeNull();
    await fireEvent.press(within(box()).getByRole("button", { name: `See ${GYM_NAME}’s run plan` }));
    expect(await screen.findByText("Week 1 of 3")).toBeTruthy();
  });

  it("after the last week: finished, and who to ask for the next one, with Contact the gym", async () => {
    const s = gymServer({ where: "finished" });
    const box = await openDashboard(s);
    expect(within(box()).getByText("You’ve reached the end of 10K builder.")).toBeTruthy();
    expect(within(box()).getByText(`Ask ${GYM_NAME} for your next plan.`)).toBeTruthy();
    expect(within(box()).getByRole("button", { name: "Contact the gym" })).toBeTruthy();
    expect(within(box()).queryByRole("button", { name: GO_RUNNING })).toBeNull();
    expect(within(box()).queryByText(/Interval run/)).toBeNull();
  });

  it("a week gone by with a run missed reads No more runs this week, never All runs done", async () => {
    const s = gymServer({ where: "missed" });
    const box = await openRunning(s);
    expect(within(box()).getByText("No more runs this week.")).toBeTruthy();
    expect(within(box()).queryByText("All runs done this week.")).toBeNull();
    expect(within(box()).queryByRole("button", { name: START_TODAY })).toBeNull();
  });

  it("a gym that gave no run plan says so, with Contact the gym, on both screens", async () => {
    const s = gymServer({ where: "none", pick: "gym" });
    const box = await openDashboard(s);
    expect(within(box()).getByText(`${GYM_NAME} hasn’t given you a run plan.`)).toBeTruthy();
    expect(within(box()).getByRole("button", { name: "Contact the gym" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    const plan = await screen.findByTestId("run-plan-box");
    expect(within(plan).getByText(`${GYM_NAME} hasn’t given you a run plan.`)).toBeTruthy();
    expect(within(plan).queryByRole("button", { name: START_TODAY })).toBeNull();
  });
});

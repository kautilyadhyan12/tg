import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { RunRecords } from "@app/shared";
import { App } from "../../src/App";
import { newRecords } from "../../src/screens/running/runRecords";
import { SEE_PRO } from "../../src/screens/pro/ProTeaser";
import { dayKey, fakeServer, kept, memoryStore, tokens, type Reply } from "../kit";

// The free plan's last 7 days (ROADMAP Stage 5 21e-iv-a; Kd, rulings/2026-12-05-21e-plan.md: "Last 90 days should be 7
// days"), as the phone says it. The server sends a free person nothing older; the phone says which days are shown, that the
// older ones are kept, and See KWAZO Pro, under Your runs, the runs' calendar, the Food page's older days, 30 days of food
// and Body. The person's plan is `world.days`, as GET /v1/entitlements/me answers its `history_days`.
//
// THE WORST THING: Ravi pays (every day, -1), or the server is older and does not say, and he is told his past is cut
// short. The first tests.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const NOTE = "past-days-note";
const PLAN = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
const TARGETS = { targets: PLAN, missing: [], targetWrongSide: false, source: "app", appTargets: PLAN, own: null, ownHeld: null };

/** A run two days ago, as Your runs lists it. */
const RUN = {
  id: "00000000-0000-4000-8000-000000000001",
  startedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  durationS: 1800,
  distanceM: 5200,
  routeName: null,
  kcalPoint: 340,
  source: "mobile",
  name: "Morning Run",
  day: dayKey(2),
  elapsedS: 1890,
  climbM: 12,
  shape: null,
  indoor: false,
  fromApp: null,
};
const RECORD = { runId: RUN.id, name: RUN.name, startedAt: RUN.startedAt, day: RUN.day, value: 1500, before: null };
/** A weigh-in two days ago, as Body lists it. */
const WEIGH_IN = { id: "00000000-0000-4000-8000-0000000000b1", measuredAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), weightKg: 70.4, metrics: {}, source: "manual", createdAt: new Date().toISOString() };

/** `days`: the plan's `history_days`, or undefined for a server from before it, which does not say. */
interface World {
  days: number | undefined;
  measurements?: unknown[];
}

function server(world: World) {
  const free = world.days !== undefined && world.days !== -1;
  return fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/entitlements/me": () => ({
      status: 200,
      body: { entitlements: { pro_features: !free, ...(world.days === undefined ? {} : { history_days: world.days }) }, source: free ? "free" : "own_subscription" },
    }),
    "/v1/nutrition/targets": ok(TARGETS),
    "/v1/nutrition/meals": ok({ items: [], nextCursor: null }),
    "/v1/nutrition/body-measurements": () => ({ status: 200, body: { items: world.measurements ?? [WEIGH_IN], nextCursor: null } }),
    "/v1/workouts": ok({ items: [], nextCursor: null, limitedToDays: free ? world.days : null, hasAnyWorkouts: false }),
    "/v1/training/days": ok({ from: dayKey(364), to: dayKey(0), days: [], limitedToDays: free ? world.days : null }),
    "/v1/geo/runs": ok({ items: [RUN], nextCursor: null, months: [{ month: RUN.day.slice(0, 7), runs: 1, distanceM: RUN.distanceM }], total: { runs: 1, distanceM: RUN.distanceM } }),
    "/v1/geo/runs/records": ok({ k1: null, mile: null, k5: RECORD, k10: null, longest: null }),
    "/v1/geo/runs/days": ok({ month: RUN.day.slice(0, 7), days: [{ day: RUN.day, runs: 1, distanceM: RUN.distanceM }], first: RUN.day }),
  });
}

async function open(s: ReturnType<typeof server>) {
  await render(<App extra={extra} ask={s.ask} store={memoryStore(kept(1))} wait={noWait} />);
  await screen.findAllByRole("tab");
}
const openTab = async (name: string) => {
  await fireEvent.press(await screen.findByRole("tab", { name }));
};
/** The plan has been read: the server was asked for it and its answer is drawn. */
async function planRead(s: ReturnType<typeof server>) {
  await waitFor(() => {
    expect(s.paths()).toContain("/v1/entitlements/me");
  });
}
async function openYourRuns() {
  await openTab("Workout");
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  await fireEvent.press(await screen.findByRole("button", { name: "See all your runs" }));
  expect(await screen.findByRole("button", { name: "Pick a day" }, { timeout: 4000 })).toBeTruthy();
  expect((await screen.findAllByRole("button", { name: /^Morning Run, / })).length).toBeGreaterThan(0);
}
async function openBody() {
  await openTab("Me");
  await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
  await openTab("Body");
  expect(await screen.findByText("Body Measurements")).toBeTruthy();
}
async function openCalendar() {
  await openTab("Me");
  await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
  await openTab("Calendar");
  expect(await screen.findByText("Activity")).toBeTruthy();
}
async function backDays(n: number) {
  await openTab("Food");
  for (let i = 0; i < n; i++) await fireEvent.press(await screen.findByRole("button", { name: "Previous day" }));
}

describe("the free plan's last 7 days on the phone (the worst thing: somebody who pays is told his past is cut short)", () => {
  it("WORST THING: Ravi, who pays, is told of no limit under Your runs, its calendar, his records or Body", async () => {
    const s = server({ days: -1 });
    await open(s);
    await planRead(s);
    await openYourRuns();
    expect(screen.queryByTestId(NOTE)).toBeNull();
    expect(screen.queryByText(/in your last 7 days/)).toBeNull();
    expect(screen.queryByText("From your last 7 days")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Pick a day" }));
    expect(await screen.findByText("Pick a day")).toBeTruthy();
    expect(screen.queryByTestId(NOTE)).toBeNull();
  });

  it("WORST THING: Ravi, who pays, is told of no limit under his workouts' calendar, month or year", async () => {
    const s = server({ days: -1 });
    await open(s);
    await planRead(s);
    await openCalendar();
    expect(screen.queryByTestId(NOTE)).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Year" }));
    expect(screen.queryByTestId(NOTE)).toBeNull();
  });

  it("WORST THING: Ravi, who pays, reads an older day of food and 30 days of it, and his Body, with no limit", async () => {
    const s = server({ days: -1 });
    await open(s);
    await planRead(s);
    await backDays(10);
    expect(await screen.findByText(/^Macros · /)).toBeTruthy();
    expect(screen.queryByTestId(NOTE)).toBeNull();
    await fireEvent.press(await screen.findByRole("tab", { name: "Week" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "30 days" }));
    await waitFor(() => {
      expect(s.asked.some((a) => a.path === "/v1/nutrition/food-week" && a.search === "?days=30")).toBe(true);
    });
    expect(screen.queryByTestId(NOTE)).toBeNull();
    await openBody();
    expect(screen.queryByTestId(NOTE)).toBeNull();
  });

  it("WORST THING: a server that does not say the plan's days tells nobody of a limit", async () => {
    const s = server({ days: undefined });
    await open(s);
    await planRead(s);
    await openYourRuns();
    await backDays(10);
    await openBody();
    expect(screen.queryByTestId(NOTE)).toBeNull();
    expect(screen.queryByText(/your last 7 days/)).toBeNull();
  });
});

describe("a free person is told which days are shown, that the rest is kept, and KWAZO Pro", () => {
  it("Your runs: the 7 days' count, the note at the list's end, and See KWAZO Pro opens the KWAZO Pro page", async () => {
    const s = server({ days: 7 });
    await open(s);
    await planRead(s);
    await openYourRuns();
    expect(await screen.findByText(/^1 run · .* in your last 7 days$/)).toBeTruthy();
    const note = await screen.findByTestId(NOTE);
    expect(within(note).getByText("Showing your last 7 days")).toBeTruthy();
    expect(within(note).getByText("Any older runs are still saved. KWAZO Pro shows them all.")).toBeTruthy();
    await fireEvent.press(within(note).getByRole("button", { name: SEE_PRO }));
    expect(await screen.findByTestId("pro-page")).toBeTruthy();
  });

  it("the runs' calendar and the records say the 7 days", async () => {
    const s = server({ days: 7 });
    await open(s);
    await planRead(s);
    await openTab("Workout");
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    const records = await screen.findByTestId("your-records");
    expect(within(records).getByText("From your last 7 days")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "See all your runs" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pick a day" }, { timeout: 4000 }));
    await waitFor(() => {
      expect(screen.getAllByTestId(NOTE).length).toBeGreaterThan(1);
    });
  });

  it("the workouts' calendar says the 7 days under its days, month and year", async () => {
    const s = server({ days: 7 });
    await open(s);
    await planRead(s);
    await openCalendar();
    const note = await screen.findByTestId(NOTE);
    expect(within(note).getByText("Any older workouts are still saved. KWAZO Pro shows them all.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Year" }));
    expect(within(await screen.findByTestId(NOTE)).getByText("Showing your last 7 days")).toBeTruthy();
  });

  it("Food: a day before the 7 shows the note in place of its macros and meals, never an empty day; the 7th day back is whole", async () => {
    const s = server({ days: 7 });
    await open(s);
    await planRead(s);
    await backDays(6);
    expect(await screen.findByText(/^Macros · /)).toBeTruthy();
    expect(screen.queryByTestId(NOTE)).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Previous day" }));
    const note = await screen.findByTestId(NOTE);
    expect(within(note).getByText("Any older meals are still saved. KWAZO Pro shows them all.")).toBeTruthy();
    expect(screen.queryByText(/^Macros · /)).toBeNull();
    expect(screen.queryByText(/logged yet\.$/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Next day" }));
    expect(await screen.findByText(/^Macros · /)).toBeTruthy();
    expect(screen.queryByTestId(NOTE)).toBeNull();
  });

  it("Food's 30 days say the 7 days, and are not asked for", async () => {
    const s = server({ days: 7 });
    await open(s);
    await planRead(s);
    await openTab("Food");
    await fireEvent.press(await screen.findByRole("tab", { name: "Week" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "30 days" }));
    const note = await screen.findByTestId(NOTE);
    expect(within(note).getByText("Showing your last 7 days")).toBeTruthy();
    expect(s.asked.some((a) => a.path === "/v1/nutrition/food-week" && a.search === "?days=30")).toBe(false);
  });

  it("an older day's 30 days: the page's one note above, and one line in the box, never the note twice", async () => {
    const s = server({ days: 7 });
    await open(s);
    await planRead(s);
    await backDays(7);
    expect(await screen.findByTestId(NOTE)).toBeTruthy();
    await fireEvent.press(await screen.findByRole("tab", { name: "Week" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "30 days" }));
    expect(await screen.findByText("KWAZO Pro shows all 30 days.")).toBeTruthy();
    expect(screen.getAllByTestId(NOTE)).toHaveLength(1);
    expect(screen.getAllByText("Showing your last 7 days")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: SEE_PRO })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Next day" }));
    const note = await screen.findByTestId(NOTE);
    expect(within(note).getByText("Showing your last 7 days")).toBeTruthy();
    expect(screen.queryByText("KWAZO Pro shows all 30 days.")).toBeNull();
  });

  it("Body: the note under the entries; with none in the 7 days, never \"No measurements yet\"", async () => {
    const s = server({ days: 7, measurements: [] });
    await open(s);
    await planRead(s);
    await openBody();
    expect(await screen.findByText("No measurements in your last 7 days")).toBeTruthy();
    expect(screen.queryByText("No measurements yet")).toBeNull();
    expect(within(await screen.findByTestId(NOTE)).getByText("Any older entries are still saved. KWAZO Pro shows them all.")).toBeTruthy();
  });
});

describe("a run just finished is a new record against every run, whatever the plan", () => {
  const records = (k5: number | null, allTime?: number | null): RunRecords => ({
    k1: null,
    mile: null,
    k5: k5 === null ? null : { ...RECORD, value: k5 },
    k10: null,
    longest: null,
    ...(allTime === undefined ? {} : { allTime: { k1: null, mile: null, k5: allTime, k10: null, longest: null } }),
  });
  const bests = { k1: null, mile: null, k5: 1550, k10: null };
  it.each([
    { who: "no plan limit: the records are every run's", rec: records(1600), out: [{ kind: "k5", value: 1550, before: 1600 }] },
    { who: "the 7 days' best is slower, every run's is faster: no new record", rec: records(1600, 1500), out: [] },
    { who: "faster than every run's: a new record, before it every run's best", rec: records(1600, 1580), out: [{ kind: "k5", value: 1550, before: 1580 }] },
    { who: "none in the 7 days, an older one faster: no new record", rec: records(null, 1500), out: [] },
    { who: "none ever: the first", rec: records(null, null), out: [{ kind: "k5", value: 1550, before: null }] },
  ])("$who", ({ rec, out }) => {
    expect(newRecords(bests, 5200, rec, "metric").filter((r) => r.kind === "k5")).toEqual(out);
  });
});

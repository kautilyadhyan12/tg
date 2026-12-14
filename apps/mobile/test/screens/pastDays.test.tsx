import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { RunRecords } from "@app/shared";
import { App } from "../../src/App";
import { newRecords } from "../../src/screens/running/runRecords";
import { dayStand, movedOn, usePastDays } from "../../src/screens/pro/PastDays";
import { ProStateProvider } from "../../src/screens/pro/ProState";
import { SEE_PRO } from "../../src/screens/pro/ProTeaser";
import { SessionProvider, useSession } from "../../src/session/SessionProvider";
import type { Session } from "../../src/session/session";
import { RAVI, dayKey, fakeServer, kept, memoryStore, tokens, type Reply } from "../kit";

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

/** `days`: the plan's `history_days`, or undefined for a server from before it, which does not say. `from`: when the
 *  server says the days begin; by default the start of the 6th day back on this phone's clock, today the 7th. */
interface World {
  days: number | undefined;
  measurements?: unknown[];
  from?: Date;
  /** The runs calendar's first day, as the server says; by default the run's own. */
  first?: string;
}

/** The start of the day `back` days before today, on this phone's clock. */
const startBack = (back: number): Date => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
};

function server(world: World) {
  const free = world.days !== undefined && world.days !== -1;
  return fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/entitlements/me": () => ({
      status: 200,
      body: {
        entitlements: { pro_features: !free, ...(world.days === undefined ? {} : { history_days: world.days }) },
        source: free ? "free" : "own_subscription",
        ...(world.days === undefined ? {} : { history_from: free ? (world.from ?? startBack(6)).toISOString() : null }),
      },
    }),
    "/v1/nutrition/targets": ok(TARGETS),
    "/v1/nutrition/meals": ok({ items: [], nextCursor: null }),
    "/v1/nutrition/body-measurements": () => ({ status: 200, body: { items: world.measurements ?? [WEIGH_IN], nextCursor: null } }),
    "/v1/workouts": ok({ items: [], nextCursor: null, limitedToDays: free ? world.days : null, hasAnyWorkouts: false }),
    "/v1/training/days": ok({ from: dayKey(364), to: dayKey(0), days: [], limitedToDays: free ? world.days : null }),
    "/v1/geo/runs": ok({ items: [RUN], nextCursor: null, months: [{ month: RUN.day.slice(0, 7), runs: 1, distanceM: RUN.distanceM }], total: { runs: 1, distanceM: RUN.distanceM } }),
    "/v1/geo/runs/records": ok({ k1: null, mile: null, k5: RECORD, k10: null, longest: null }),
    "/v1/geo/runs/days": ok({ month: RUN.day.slice(0, 7), days: [{ day: RUN.day, runs: 1, distanceM: RUN.distanceM }], first: world.first ?? RUN.day }),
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

  it("the runs' calendar: a day before the 7 is faint and takes no press, never \"No runs on\" (its review, H1)", async () => {
    // The calendar is let back a month, so that the day before the 7 can be reached whatever today's date.
    const s = server({ days: 7, first: dayKey(10) });
    await open(s);
    await planRead(s);
    await openYourRuns();
    await fireEvent.press(screen.getByRole("button", { name: "Pick a day" }));
    if (dayKey(7).slice(0, 7) !== dayKey(0).slice(0, 7)) await fireEvent.press(await screen.findByRole("button", { name: "Month before" }));
    const older = await screen.findByRole("button", { name: calendarSaid(startBack(7)) });
    expect(older.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(older);
    expect(screen.queryByText(/^No runs on /)).toBeNull();
    expect(screen.queryByText(/^Runs on .* and before$/)).toBeNull();
    expect(screen.getByText("Pick a day")).toBeTruthy();
  });

  it("a day whose first hours the server does not read keeps its meals, and says so under its macros (its review, L2)", async () => {
    // The server counts the days from 5½ hours into the 6th day back (another zone than the phone's).
    const s = server({ days: 7, from: new Date(startBack(6).getTime() + 330 * 60_000) });
    await open(s);
    await planRead(s);
    await backDays(6);
    expect(await screen.findByText(/^Macros · /)).toBeTruthy();
    expect(await screen.findByTestId(NOTE)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
    expect(await screen.findByTestId(NOTE)).toBeTruthy();
    expect(screen.queryByText(/^Macros · /)).toBeNull();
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

/** What a screen reader says for a day of the runs calendar with no run: "Monday 7". */
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
function calendarSaid(day: Date): string {
  return `${WEEKDAYS[(day.getDay() + 6) % 7] ?? ""} ${String(day.getDate())}`;
}

describe("where a day stands against the plan's first instant (its review, L2)", () => {
  const day = new Date(2026, 11, 8, 15, 0);
  it.each([
    ["no limit", null, "shown"],
    ["the days begin at its start", new Date(2026, 11, 8), "shown"],
    ["they begin days before it", new Date(2026, 11, 1), "shown"],
    ["they begin 5½ hours into it", new Date(2026, 11, 8, 5, 30), "cut"],
    ["they begin a minute before its end", new Date(2026, 11, 8, 23, 59), "cut"],
    ["they begin at the next day's start", new Date(2026, 11, 9), "before"],
    ["they begin days after it", new Date(2026, 11, 14), "before"],
  ] as const)("%s: %s", (_name, from, stand) => {
    expect(dayStand(day, from)).toBe(stand);
  });
});

describe("the app left open past midnight: the days move on with the phone's date (its re-check, N1)", () => {
  const from = new Date(2026, 11, 8, 0, 0);
  it.each([
    ["heard today", new Date(2026, 11, 14, 9, 0), new Date(2026, 11, 14, 23, 59), new Date(2026, 11, 8, 0, 0)],
    ["heard before midnight, read after it", new Date(2026, 11, 14, 23, 50), new Date(2026, 11, 15, 0, 5), new Date(2026, 11, 9, 0, 0)],
    ["heard three days ago", new Date(2026, 11, 11, 12, 0), new Date(2026, 11, 14, 8, 0), new Date(2026, 11, 11, 0, 0)],
    ["the phone's clock set back", new Date(2026, 11, 14, 9, 0), new Date(2026, 11, 13, 9, 0), new Date(2026, 11, 8, 0, 0)],
  ] as const)("%s", (_name, heard, now, moved) => {
    expect(movedOn(from, heard, now).getTime()).toBe(moved.getTime());
  });

  it("a day that has just left the plan's days, opened after midnight, is the note, never an empty day", () => {
    const heard = new Date(2026, 11, 14, 23, 50);
    const now = new Date(2026, 11, 15, 0, 5);
    expect(dayStand(new Date(2026, 11, 8, 12, 0), from)).toBe("shown");
    expect(dayStand(new Date(2026, 11, 8, 12, 0), movedOn(from, heard, now))).toBe("before");
  });
});

describe("somebody else signs in on the phone: never the last person's 7 days (its review, T4)", () => {
  const ASHA = { ...RAVI, id: "3c1d2e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", email: "asha@example.com", displayName: "Asha" };
  const noGoogle = () => Promise.resolve({ kind: "failed" as const });

  it("Ravi is free; Asha signs in and her plan cannot be read: no limit is said, never Ravi's 7 days", async () => {
    let cannot = false;
    const s = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/auth/logout": ok({}),
      "/v1/auth/code/verify": ok({ user: ASHA, isNewAccount: false, tokens: tokens(7) }),
      "/v1/entitlements/me": () =>
        cannot
          ? { status: 503, body: { error: "unavailable", message: "Try again." } }
          : { status: 200, body: { entitlements: { pro_features: false, history_days: 7 }, source: "free", history_from: startBack(6).toISOString() } },
    });
    const held: { session: Session | null } = { session: null };
    function Probe() {
      const { session } = useSession();
      const days = usePastDays();
      useEffect(() => {
        held.session = session;
      }, [session]);
      return <Text testID="days">{days === null ? "none" : String(days)}</Text>;
    }
    await render(
      <SafeAreaProvider>
        <SessionProvider server={{ apiUrl: extra.apiUrl, ask: s.ask }} store={memoryStore(kept(1))} google={noGoogle} wait={noWait}>
          <ProStateProvider>
            <Probe />
          </ProStateProvider>
        </SessionProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("days").props.children).toBe("7");
    });
    cannot = true;
    await act(async () => {
      await held.session?.signOut();
    });
    await act(async () => {
      await held.session?.verifyCode(ASHA.email, "123456");
    });
    await waitFor(() => {
      expect(s.asked.filter((a) => a.path === "/v1/entitlements/me").length).toBeGreaterThan(1);
    });
    expect(screen.getByTestId("days").props.children).toBe("none");
  });
});

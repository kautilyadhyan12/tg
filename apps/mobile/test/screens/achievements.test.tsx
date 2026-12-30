import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { badgeStage, leaderboardResponseSchema } from "@app/shared";
import { App } from "../../src/App";
import { pictures } from "../../src/look/pictures";
import type { Ask } from "../../src/session/calls";
import { ACHIEVEMENTS_READS } from "../../src/screens/achievements/AchievementsPage";
import { fakeServer as kitServer, kept, memoryStore, refusal, tokens, type Reply, type Route } from "../kit";

// Me → Achievements (35c-iii). The worst thing on the phone: a badge drawn as earned that the server says is not, so
// the first test reads every medal's own words with one badge reached but not yet awarded beside one earned.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

const ME = {
  streak: { current: 2, longest: 3, freezesAvailable: 1, thisWeek: false, freezeLastWeek: false },
  week: { trainingDays: 0, plannedDays: null, perfect: false },
  xp: { total: 1240, level: 4, xpInLevel: 140, xpForNext: 300, progressPct: 46.7, nextLevelAt: 1400 },
  achievements: [{ code: "first_workout", earnedAt: "2026-10-14T12:00:00.000Z" }],
};
const badge = (code: string, tier: string, target: number, current: number, earnedAt: string | null = null) => ({
  code,
  badge: badgeStage(code)?.badge ?? code,
  tier,
  xp: { bronze: 50, silver: 100, gold: 200, platinum: 400 }[tier] ?? 50,
  earnedAt,
  current,
  target,
  count: current,
});
const BADGES = {
  badges: [
    badge("first_workout", "bronze", 1, 1, "2026-10-14T12:00:00.000Z"),
    badge("ten_workouts", "silver", 10, 8),
    // Reached, not awarded: the server awards on its read, but a phone shown this must still not say earned.
    badge("fifty_workouts", "gold", 50, 50),
    badge("streak_3", "bronze", 3, 2),
    badge("form_master", "bronze", 5, 3),
    badge("moon_landing", "gold", 1, 0),
  ],
};
const challenge = (code: string, measure: string, difficulty: string, target: number, current: number, more: object = {}) => ({ code, measure, difficulty, target, current, done: current >= target, xp: 200, held: null, ...more });
const WEEK = {
  weekStart: "2026-11-02",
  weekEnd: "2026-11-08",
  challenges: [
    challenge("train_days_3", "training_days", "easy", 3, 3),
    challenge("food_days_5", "food_days", "medium", 5, 2),
    challenge("train_minutes_300", "training_minutes", "hard", 300, 94, { held: { code: "safe_mode" } }),
  ],
  xpThisWeek: 200,
};

type Place = { id: string; name: string };
const IRON: Place = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House" };
const org = (gym: Place) => ({
  ...gym, city: null, orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "Asia/Kolkata", locale: "en",
  currencyDisplay: "INR", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z",
});
const DAYS = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"];
const FLAMES = ["yes", "no", "yes", "no", "no", "no", "open"];
const PRIYA = "11111111-1111-4111-8111-111111111111";
const ME_ID = "22222222-2222-4222-8222-222222222222";
const BOARD = leaderboardResponseSchema.parse({
  gymId: IRON.id, gymName: IRON.name, timezone: "Asia/Kolkata", board: "gym_days", period: "this_week", from: DAYS[0], to: DAYS[6],
  circleDays: DAYS, status: "shown", boardsOff: [], ranked: 3,
  rows: [
    { userId: PRIYA, name: "Priya S.", initials: "PS", place: 1, value: 5, circles: FLAMES, isMe: false },
    { userId: ME_ID, name: "Ravi K.", initials: "RK", place: 2, value: 2, circles: FLAMES, isMe: true },
  ],
  me: { value: 2, place: 2, hidden: null, toNextPlace: 3, nextPlace: 1, circles: FLAMES },
  asOf: "2026-11-05T06:00:00.000Z",
});

/** The kit's server, with routes that also name their query (a board's own board and period). */
function server(over: Record<string, Route> = {}) {
  const routes: Record<string, Route> = {
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    [ACHIEVEMENTS_READS.me]: ok(ME),
    [ACHIEVEMENTS_READS.badges]: ok(BADGES),
    [ACHIEVEMENTS_READS.challenges]: ok(WEEK),
    ...over,
  };
  const kit = kitServer(routes);
  const ask: Ask = async (url, init) => {
    const { pathname, search } = new URL(url);
    const exact = search === "" ? undefined : routes[pathname + search];
    if (search !== "" && exact === undefined && pathname.includes("/leaderboard")) return { ok: false, status: 404, json: () => Promise.resolve(refusal(404, "not_found", "Not found").body) };
    if (exact === undefined) return kit.ask(url, init);
    kit.asked.push({ method: init.method ?? "GET", path: pathname + search, body: undefined, headers: init.headers ?? {} });
    const reply = await exact(undefined);
    return { ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) };
  };
  return { ...kit, ask };
}

/** A little time for replies already answered to be drawn. */
const settle = (ms = 30) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

async function openAchievements(ask: Ask) {
  await render(<App extra={extra} store={memoryStore(kept(1))} ask={ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Achievements" }));
}

describe("Me → Achievements", () => {
  it("draws only what the server says is earned as earned", async () => {
    await openAchievements(server().ask);
    expect(await screen.findByLabelText("First Workout, Bronze. Earned 14 Oct.")).toBeTruthy();
    expect(screen.getByLabelText("10 Workouts, Silver. Not earned yet, 8 of 10 workouts.")).toBeTruthy();
    expect(screen.getByLabelText("50 Workouts, Gold. Not earned yet, 50 of 50 workouts.")).toBeTruthy();
    expect(screen.getByLabelText("3-Week Streak, Bronze. Not earned yet, 2 of 3 weeks.")).toBeTruthy();
    expect(screen.getByLabelText("Form Master, Bronze. Not earned yet, 3 of 5 workouts.")).toBeTruthy();
    expect(screen.queryAllByLabelText(/Earned/)).toHaveLength(1);
    // A code this phone does not know is left out, never shown raw, and is not counted.
    expect(screen.queryByText(/moon/i)).toBeNull();
    expect(screen.getByText("1,240 XP · 1 of 5 badges")).toBeTruthy();
    expect(screen.getByText("160 XP to Level 5")).toBeTruthy();
    expect(screen.getByLabelText("Level 4")).toBeTruthy();
    for (const name of ["Badges", "Challenges"]) expect(screen.getByRole("tab", { name })).toBeTruthy();
    // Ravi is in no gym: no Leaderboard tab while the worldwide board waits.
    expect(screen.queryByRole("tab", { name: "Leaderboard" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Badges" }).props.accessibilityState).toEqual({ selected: true });
  });

  // Found on the walk: the badges' read awards a badge already reached, with its XP; the level read at the same moment
  // still said the XP before it.
  it("reads the level again once the badges are in, so a badge awarded on the read shows its XP", async () => {
    let badgesRead = false;
    const s = server({
      [ACHIEVEMENTS_READS.me]: () => ({ status: 200, body: badgesRead ? { ...ME, xp: { ...ME.xp, total: 1390, nextLevelAt: 1400 } } : ME }),
      [ACHIEVEMENTS_READS.badges]: () => {
        badgesRead = true;
        return { status: 200, body: BADGES };
      },
    });
    await openAchievements(s.ask);
    expect(await screen.findByText("1,390 XP · 1 of 5 badges")).toBeTruthy();
    expect(screen.getByText("10 XP to Level 5")).toBeTruthy();
  });

  it("a badge pressed opens its box: not earned yet, what it takes, how far to go", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByLabelText("10 Workouts, Silver. Not earned yet, 8 of 10 workouts."));
    expect(await screen.findByText("Not earned yet")).toBeTruthy();
    expect(screen.getByText("Finish 10 workouts of 5 minutes or longer.")).toBeTruthy();
    expect(screen.getByText("of 10 workouts")).toBeTruthy();
    expect(screen.getByText("+100")).toBeTruthy();
    expect(screen.getByText("XP when earned")).toBeTruthy();
    expect(screen.getByText("2 more workouts to go.")).toBeTruthy();
  });

  it("an earned badge's box says the day, with no bar", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByLabelText("First Workout, Bronze. Earned 14 Oct."));
    expect(await screen.findByText("Earned 14 Oct")).toBeTruthy();
    expect(screen.queryByText(/to go\./)).toBeNull();
  });

  it("Challenges: the week, each challenge's laurel, done, to go and paused", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByRole("tab", { name: "Challenges" }));
    expect(await screen.findByText("2 – 8 Nov · new ones on Monday")).toBeTruthy();
    expect(screen.getByText("of 600 XP")).toBeTruthy();
    // Found on 45a's walk: "Any workout counts" stood over a rule that leaves out one under five minutes.
    expect(screen.getAllByText("Workouts of 5 minutes or longer.").length).toBe(2);
    expect(screen.queryByText(/Any workout counts/)).toBeNull();
    expect(screen.getByLabelText("1 of 3 done")).toBeTruthy();
    expect(screen.getByLabelText("3 of 3, done")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
    expect(screen.getByLabelText("2 of 5")).toBeTruthy();
    expect(screen.getByText("3 to go")).toBeTruthy();
    expect(screen.getByLabelText("94 of 300 min")).toBeTruthy();
    expect(screen.getByText("Paused in Safe mode")).toBeTruthy();
  });

  it("a challenge pressed opens its box: what counts, how far, its XP and the week's end", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByRole("tab", { name: "Challenges" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Log your food on 5 days, Medium, 2 of 5. See more" }));
    expect(await screen.findByText("A day with any meal logged counts.")).toBeTruthy();
    expect(screen.getByText("of 5 days")).toBeTruthy();
    expect(screen.getByText("XP when done")).toBeTruthy();
    expect(screen.getByText("Sun")).toBeTruthy();
    expect(screen.getByText("ends 8 Nov")).toBeTruthy();
    expect(screen.getByText("3 to go this week.")).toBeTruthy();
  });

  it("a paused challenge's box says it is paused, never how far to go", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByRole("tab", { name: "Challenges" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Train for 300 minutes, Hard, 94 of 300 min. See more" }));
    expect(await screen.findByText("Paused in Safe mode until the week ends.")).toBeTruthy();
    expect(screen.queryByText(/to go this week/)).toBeNull();
  });

  it("somebody with no gym has no Leaderboard tab while the worldwide board waits: Badges and Challenges only", async () => {
    const s = server();
    await openAchievements(s.ask);
    await waitFor(() => {
      expect(s.asked.some((one) => one.path === ACHIEVEMENTS_READS.places)).toBe(true);
    });
    await settle();
    expect(screen.getAllByRole("tab").map((one) => one.props.accessibilityLabel as string)).toEqual(expect.arrayContaining(["Badges", "Challenges"]));
    expect(screen.queryByRole("tab", { name: "Leaderboard" })).toBeNull();
    expect(screen.queryByText("Worldwide")).toBeNull();
    expect(screen.queryByText("Coming soon")).toBeNull();
  });

  it("the worst thing: a member of a gym keeps the Leaderboard tab beside Badges and Challenges", async () => {
    const s = server({ "/v1/orgs/mine": ok({ orgs: [org(IRON)], formerOrgs: [] }), [`/v1/orgs/${IRON.id}/leaderboard?board=gym_days&period=this_week`]: ok(BOARD) });
    await openAchievements(s.ask);
    expect(await screen.findByRole("tab", { name: "Leaderboard" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Badges" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Challenges" })).toBeTruthy();
  });

  it("somebody this phone knows has no business gets no Leaderboard tab when their places could not be read (21o)", async () => {
    const s = server({ "/v1/orgs/mine": () => refusal(503, "unavailable", "Down") });
    const store = memoryStore(JSON.stringify({ ...(JSON.parse(kept(1)) as Record<string, unknown>), belongs: false }));
    await render(<App extra={extra} store={store} ask={s.ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Achievements" }));
    await waitFor(() => {
      expect(s.asked.some((one) => one.path === ACHIEVEMENTS_READS.places)).toBe(true);
    });
    await settle();
    expect(screen.getByRole("tab", { name: "Badges" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Leaderboard" })).toBeNull();
  });

  it("Leaderboard whose gyms could not be read says so, never that they haven't joined, and Try again shows the board", async () => {
    let up = false;
    const s = server({
      "/v1/orgs/mine": () => (up ? { status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } } : refusal(503, "unavailable", "Down")),
      [`/v1/orgs/${IRON.id}/leaderboard?board=gym_days&period=this_week`]: ok(BOARD),
    });
    await openAchievements(s.ask);
    await fireEvent.press(await screen.findByRole("tab", { name: "Leaderboard" }));
    expect(await screen.findByText("The leaderboard couldn’t load.")).toBeTruthy();
    expect(screen.queryByText("You haven’t joined a gym or studio yet.")).toBeNull();
    up = true;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("1st, Priya S., 5 visits. See their profile")).toBeTruthy();
    expect(screen.queryByText("The leaderboard couldn’t load.")).toBeNull();
  });

  it("Leaderboard at a gym: the same board as Your Rank, a lane each, the person's own as You", async () => {
    const s = server({ "/v1/orgs/mine": ok({ orgs: [org(IRON)], formerOrgs: [] }), [`/v1/orgs/${IRON.id}/leaderboard?board=gym_days&period=this_week`]: ok(BOARD) });
    await openAchievements(s.ask);
    await fireEvent.press(await screen.findByRole("tab", { name: "Leaderboard" }));
    expect(await screen.findByLabelText("1st, Priya S., 5 visits. See their profile")).toBeTruthy();
    // Each lane's number says what it counts, as Your place does.
    expect(screen.getAllByText("visits")).toHaveLength(2);
    expect(screen.getByLabelText("2nd, you, 2 visits. See your profile")).toBeTruthy();
    expect(screen.getByText("Visits · This week")).toBeTruthy();
    expect(screen.getByText("Your place · 2 visits")).toBeTruthy();
    expect(screen.getByText("3 more visits to reach 1st")).toBeTruthy();
    expect(screen.getByRole("button", { name: "See the full board" })).toBeTruthy();
    expect(screen.queryByText("Worldwide")).toBeNull();
  });
});

describe("Achievements when the level cannot be read (31h round one)", () => {
  it("says so with Try again, its bars stand still and are never read as Loading; Try again shows the level", async () => {
    let up = false;
    await openAchievements(server({ [ACHIEVEMENTS_READS.me]: () => (up ? { status: 200, body: ME } : refusal(503, "unavailable", "Down")) }).ask);
    expect(await screen.findByText("Your level couldn’t load.")).toBeTruthy();
    expect(screen.getByLabelText("Level couldn’t load")).toBeTruthy();
    expect(screen.getAllByTestId("failed-bar").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByLabelText("Level loading")).toBeNull();
    up = true;
    await fireEvent.press(screen.getByLabelText("Load your level again"));
    expect(await screen.findByLabelText("Level 4")).toBeTruthy();
    expect(screen.queryByText("Your level couldn’t load.")).toBeNull();
  });
});

describe("the Dashboard opens Achievements where its box points", () => {
  it.each([
    ["Latest Badges, View all", "Badges"],
    ["Weekly Challenges, see all", "Challenges"],
  ] as const)("%s opens on %s", async (box, tab) => {
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server().ask} />);
    await fireEvent.press(await screen.findByRole("button", { name: box }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: tab }).props.accessibilityState).toEqual({ selected: true });
    });
    expect(within(screen.getByRole("tab", { name: tab })).getByText(tab)).toBeTruthy();
  });
});

describe("Achievements → Badges: the Running shelf (37c-ii)", () => {
  const RUN_ID = "7d9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
  const record = (value: number, before: number | null) => ({ runId: RUN_ID, name: "Tempo Run", startedAt: "2026-10-20T01:30:00.000Z", day: "2026-10-20", value, before });

  it("lights only the records the server holds, writes each under its medal, and a medal's box opens its run", async () => {
    const s = server({ [ACHIEVEMENTS_READS.records]: ok({ k1: record(292, null), mile: null, k5: record(1660, 1702), k10: null, longest: record(6210, 5200) }) });
    await openAchievements(s.ask);
    const shelf = await screen.findByTestId("running-shelf");
    expect(within(shelf).getByText("3 of 4")).toBeTruthy();
    expect(within(shelf).getByLabelText("Fastest 1K, 4:52")).toBeTruthy();
    expect(within(shelf).getByLabelText("Fastest 5K, 27:40")).toBeTruthy();
    expect(within(shelf).getByLabelText("Longest run, 6.21 km")).toBeTruthy();
    expect(within(shelf).getByLabelText("Fastest 10K, not set yet. Run 10 km to set it.")).toBeTruthy();
    await fireEvent.press(within(shelf).getByLabelText("Fastest 5K, 27:40"));
    expect(await screen.findByText("Your record")).toBeTruthy();
    expect(screen.getByText("42 seconds faster than your last best.")).toBeTruthy();
    expect(screen.getByText("Tempo Run")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Tempo Run" })).toBeTruthy();
  });

  it.each<[string, number, "greeknight" | "greekrun"]>([
    ["Tempo Run", 7, "greekrun"],
    ["Tempo Run", 19, "greeknight"],
    // Round one, H1: the phone now in another time zone.
    ["Morning Run", 20, "greekrun"],
    ["Night Run", 9, "greeknight"],
  ])("63h: a record set on %s, begun at %i by the phone, opens under that run's painting", async (name, hour, picture) => {
    const set = { ...record(292, null), name, startedAt: new Date(2026, 9, 20, hour, 5).toISOString() };
    await openAchievements(server({ [ACHIEVEMENTS_READS.records]: ok({ k1: set, mile: null, k5: null, k10: null, longest: null }) }).ask);
    await fireEvent.press(within(await screen.findByTestId("running-shelf")).getByLabelText("Fastest 1K, 4:52"));
    expect(await screen.findByText("Your record")).toBeTruthy();
    // The box draws its picture once the phone has measured its width.
    for (const band of screen.container.queryAll((node) => node.props["pointerEvents"] === "none" && typeof node.props["onLayout"] === "function")) {
      await fireEvent(band, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 150 } } });
    }
    const shown = screen.container.queryAll((node) => node.props["source"] === pictures.greekrun || node.props["source"] === pictures.greeknight).map((node) => node.props["source"] as unknown);
    expect(shown.length).toBeGreaterThan(0);
    expect(new Set(shown)).toEqual(new Set([pictures[picture]]));
  });

  it("records that could not be read say so, with Try again, and the badges as before", async () => {
    let fails = true;
    const s = server({
      [ACHIEVEMENTS_READS.records]: () =>
        fails ? { status: 503, body: { error: "unavailable" } } : { status: 200, body: { k1: record(292, null), mile: null, k5: null, k10: null, longest: null } },
    });
    await openAchievements(s.ask);
    expect(await screen.findByLabelText("First Workout, Bronze. Earned 14 Oct.")).toBeTruthy();
    expect(await screen.findByText("Your running records couldn’t load.")).toBeTruthy();
    expect(screen.queryByTestId("running-shelf")).toBeNull();
    fails = false;
    await fireEvent.press(screen.getByRole("button", { name: "Load your running records again" }));
    expect(await screen.findByTestId("running-shelf")).toBeTruthy();
  });
});


import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, StyleSheet, type AppStateStatus, type ViewStyle } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { leaderboardResponseSchema, type Badge, type BadgeKey } from "@app/shared";
import { App } from "../../src/App";
import { pictures } from "../../src/look/pictures";
import type { Ask } from "../../src/session/calls";
import { forgetPersonFiles, rememberPerson } from "../../src/session/personFiles";
import { ACHIEVEMENTS_READS } from "../../src/screens/achievements/AchievementsPage";
import { badgesSeen, forgetBadgesHere } from "../../src/screens/achievements/badgesSeen";
import { rows } from "../badgeRows";
import { fakeServer as kitServer, kept, memoryStore, refusal, tokens, type Reply, type Route } from "../kit";

// Me → Achievements (35c-iii). The worst thing on the phone: a badge drawn as earned that the server says is not, so
// the first test reads every medal's own words with one badge reached but not yet awarded beside one earned.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

const ME = {
  streak: { current: 2, longest: 3, freezesAvailable: 1, thisWeek: false, freezeLastWeek: false },
  week: { weekStart: "2026-12-28", trainingDays: 0, days: [], plannedDays: null, perfect: false },
  xp: { total: 1240, level: 4, xpInLevel: 140, xpForNext: 300, progressPct: 46.7, nextLevelAt: 1400 },
  achievements: [{ code: "first_workout", earnedAt: "2026-10-14T12:00:00.000Z" }],
  safeMode: false,
};
const MONTHS = { needed: 12, now: { month: "2026-12", days: 9, left: 4 }, earned: [{ month: "2026-11", days: 14 }, { month: "2026-10", days: 12 }, { month: "2026-08", days: 17 }] };
const listOf = (...badges: Badge[][]) => ({ badges: badges.flat(), months: MONTHS, freezesAvailable: 1, asOf: new Date().toISOString() });
/** A badge's rows with these stages earned that many hours ago. */
const earned = (key: BadgeKey, ...hours: number[]): Badge[] =>
  rows(key, 0, 0).map((b, i) => ({ ...b, earnedAt: hours[i] === undefined ? null : new Date(Date.now() - hours[i] * 3_600_000).toISOString() }));
const BADGES = listOf(
  // Ten and fifty reached, not awarded: the server awards on its read, but a phone shown this must still not say earned.
  rows("workouts", 1, 50),
  rows("week_streak", 0, 2),
  rows("form_master", 0, 3),
  [{ code: "moon_landing", badge: "moon", tier: "gold", xp: 200, earnedAt: "2026-10-14T12:00:00.000Z", current: 1, target: 1, count: 1 }],
);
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

let listeners: ((state: AppStateStatus) => void)[] = [];
jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
  listeners.push(handler);
  return { remove: () => { listeners = listeners.filter((one) => one !== handler); } };
});
/** The app comes back to the front: every page on the screen reads again. */
const back = () =>
  act(async () => {
    for (const hear of [...listeners]) hear("active");
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
  });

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
    expect(await screen.findByLabelText("Workouts, Bronze. 10 of 10 to Silver.")).toBeTruthy();
    expect(screen.getByLabelText("Week Streak. Not earned yet. 2 of 3 weeks.")).toBeTruthy();
    expect(screen.getByLabelText("Form Master. Not earned yet. 3 of 5 workouts.")).toBeTruthy();
    expect(screen.getAllByText(/^(Bronze|Silver|Gold|Platinum)$/)).toHaveLength(1);
    // A code this phone does not know is left out, never shown raw, and is not counted.
    expect(screen.queryByText(/moon/i)).toBeNull();
    expect(screen.getByText("1,240 XP · 1 of 3 badges")).toBeTruthy();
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
    expect(await screen.findByText("1,390 XP · 1 of 3 badges")).toBeTruthy();
    expect(screen.getByText("10 XP to Level 5")).toBeTruthy();
  });

  it("a badge pressed opens its box: its stages, the days they were earned, what the next takes and gives", async () => {
    await openAchievements(server({ [ACHIEVEMENTS_READS.badges]: ok(listOf(rows("workouts", 2, 23))) }).ask);
    await fireEvent.press(await screen.findByLabelText("Workouts, Silver. 23 of 50 to Gold."));
    // Earned in 2026: the year is said once it is a past one.
    expect(await screen.findByLabelText(/^Bronze, earned 1 Nov(?: 2026)?$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Silver, earned 2 Nov(?: 2026)?, you are here$/)).toBeTruthy();
    expect(screen.getByLabelText("Gold, at 50 workouts")).toBeTruthy();
    expect(screen.getByLabelText("Platinum, at 100 workouts")).toBeTruthy();
    expect(screen.getByText("Workouts of 5 minutes or longer.")).toBeTruthy();
    expect(screen.getByText("+200 XP at Gold")).toBeTruthy();
    expect(screen.getByText("27 more workouts to Gold.")).toBeTruthy();
  });

  it("the worst thing in the box: a stage whose number is reached and not given is not said to be earned, nor its bar full", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByLabelText("Workouts, Bronze. 10 of 10 to Silver."));
    expect(await screen.findByLabelText("Silver, at 10 workouts")).toBeTruthy();
    expect(screen.queryAllByLabelText(/, earned /)).toHaveLength(1);
    expect(screen.queryByText("Every stage earned.")).toBeNull();
    const [lit] = screen.getByTestId("badge-bar").children;
    expect(typeof lit === "object" ? StyleSheet.flatten(lit.props.style as ViewStyle).flex : null).toBeLessThan(1);
  });

  it("with every stage earned the number keeps counting and there is no next", async () => {
    await openAchievements(server({ [ACHIEVEMENTS_READS.badges]: ok(listOf(rows("workouts", 4, 131))) }).ask);
    await fireEvent.press(await screen.findByLabelText("Workouts, Platinum. 131 workouts."));
    expect(await screen.findByText("Every stage earned.")).toBeTruthy();
    expect(screen.getByText("131")).toBeTruthy();
    expect(screen.queryByText(/XP at/)).toBeNull();
  });

  it("the Week Streak's box says how many freezes are left and what one does", async () => {
    await openAchievements(server().ask);
    await fireEvent.press(await screen.findByLabelText("Week Streak. Not earned yet. 2 of 3 weeks."));
    expect(await screen.findByText("1 freeze left")).toBeTruthy();
    expect(screen.getByText("A freeze covers one missed week. You earn one for every 4 weeks you keep, and can hold 2.")).toBeTruthy();
  });

  it("the Month Badge: this month so far, the months earned newest first, and how many on its medal", async () => {
    await openAchievements(server({ [ACHIEVEMENTS_READS.badges]: ok(listOf(rows("month_badge", 2, 3))) }).ask);
    const medal = await screen.findByLabelText("Month Badge, Silver. December: 9 of 12 days.");
    expect(within(medal).getByText("×3")).toBeTruthy();
    await fireEvent.press(medal);
    expect(await screen.findByText("Silver · ×3")).toBeTruthy();
    expect(screen.getByText("+200 XP at 6 months")).toBeTruthy();
    expect(screen.getByText("3 more days this month.")).toBeTruthy();
    expect(screen.getAllByText(/^[A-Z][a-z]+ 2026$/).map((one) => String(one.props.children))).toEqual(["November 2026", "October 2026", "August 2026"]);
    expect(screen.queryByRole("button", { name: /^Show all/ })).toBeNull();
  });

  it("years of months show six, and the rest by a button", async () => {
    const earnedMonths = Array.from({ length: 30 }, (_, i) => ({ month: `${String(2026 - Math.floor(i / 12))}-${String(12 - (i % 12)).padStart(2, "0")}`, days: 13 }));
    await openAchievements(server({ [ACHIEVEMENTS_READS.badges]: ok({ ...listOf(rows("month_badge", 4, 30)), months: { ...MONTHS, earned: earnedMonths } }) }).ask);
    await fireEvent.press(await screen.findByLabelText("Month Badge, Platinum. December: 9 of 12 days."));
    expect(await screen.findAllByText("13 days")).toHaveLength(6);
    await fireEvent.press(screen.getByRole("button", { name: "Show all 30" }));
    expect(screen.getAllByText("13 days")).toHaveLength(30);
  });

  it("a badge with one stage says the day, or that it is not earned yet, and never a stage to come", async () => {
    await openAchievements(server({ [ACHIEVEMENTS_READS.badges]: ok(listOf(rows("first_meal", 1, 40), rows("first_meal_photo", 0, 0))) }).ask);
    await fireEvent.press(await screen.findByLabelText(/^First Meal Logged, Bronze\. 1 Nov(?: 2026)?\.$/));
    expect(await screen.findByText(/^Earned 1 Nov(?: 2026)?$/)).toBeTruthy();
    expect(screen.queryByText(/XP when earned/)).toBeNull();
    await fireEvent.press(within(screen.getByTestId("sheet-box")).getByRole("button", { name: "Close" }));
    await fireEvent.press(await screen.findByLabelText("First Meal Photo. Not earned yet. 0 of 1 meal."));
    expect(await screen.findByText("Not earned yet")).toBeTruthy();
    expect(screen.getByText("+50 XP when earned")).toBeTruthy();
  });

  it("the badges earned at a place stand under its name, and nobody with no place has that shelf", async () => {
    const atGym = server({ "/v1/orgs/mine": ok({ orgs: [org(IRON)], formerOrgs: [] }), [ACHIEVEMENTS_READS.badges]: ok(listOf(rows("workouts", 1, 3), rows("gym_visits", 1, 12), rows("classes", 0, 2), rows("gym_challenges", 0, 0))) });
    await openAchievements(atGym.ask);
    expect(await screen.findByText("At Iron House")).toBeTruthy();
    expect(screen.getByLabelText("Gym Visits, Bronze. 12 of 50 to Silver.")).toBeTruthy();
    expect(screen.getAllByText("1 of 3")).toHaveLength(1);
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

// 45b: Kd's drawing of the moment a badge moves up, shown once.
describe("a badge just reached", () => {
  beforeEach(() => {
    forgetBadgesHere();
    for (const one of new Directory(Paths.document).list()) if (one.name.startsWith("badges-seen-")) one.delete();
  });
  /** The phone says the window on top has come up. */
  const cameUp = async () => {
    const top = screen.container.queryAll((node) => node.props["visible"] === true && typeof node.props["onShow"] === "function").at(-1);
    if (top === undefined) throw new Error("no window that waits to come up");
    await fireEvent(top, "show");
  };
  const withBadges = (...badges: Badge[][]) => server({ [ACHIEVEMENTS_READS.badges]: ok(listOf(...badges)) });

  it("is shown over Achievements with what was done and its XP, once: not after Done, and not when the page is opened again", async () => {
    const list = [earned("workouts", 900, 500, 1), earned("food_days", 2)];
    await openAchievements(withBadges(...list).ask);
    expect(await screen.findByText("Badge upgraded")).toBeTruthy();
    expect(screen.getByText("You finished 50 workouts.")).toBeTruthy();
    expect(screen.getByText("+200 XP")).toBeTruthy();
    expect(within(screen.getByTestId("moment-others")).getByText("Food Days")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByText("Badge upgraded")).toBeNull();
    });
    await screen.unmount();
    // The app starts again: the phone's own note, not this run's memory.
    forgetBadgesHere();
    await openAchievements(withBadges(...list).ask);
    expect(await screen.findByLabelText(/^Workouts, Gold/)).toBeTruthy();
    await settle(600);
    expect(screen.queryByText("Badge upgraded")).toBeNull();
  });

  it("nothing new, nothing shown; a whole history on a new phone is not news", async () => {
    await openAchievements(withBadges(earned("workouts", 900, 500), earned("early_bird", 400)).ask);
    expect(await screen.findByLabelText(/^Workouts, Silver/)).toBeTruthy();
    await settle(600);
    expect(screen.queryByText(/^(Badge upgraded|New badge)$/)).toBeNull();
  });

  it("opened on Challenges it waits until Badges is on the screen, and is not lost meanwhile", async () => {
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={withBadges(earned("early_bird", 1)).ask} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Weekly Challenges, see all" }));
    await settle(600);
    expect(screen.queryByText("New badge")).toBeNull();
    await fireEvent.press(await screen.findByRole("tab", { name: "Badges" }));
    expect(await screen.findByText("New badge")).toBeTruthy();
    expect(screen.getByText("You started 5 workouts before 8 am.")).toBeTruthy();
  });

  it("the note names the person, so deleting their account takes it away with their other files", async () => {
    await openAchievements(withBadges(earned("early_bird", 1)).ask);
    await screen.findByText("New badge");
    await cameUp();
    const [note, ...more] = new Directory(Paths.document).list().map((one) => one.name).filter((name) => name.startsWith("badges-seen-"));
    expect(more).toEqual([]);
    const id = /^badges-seen-(.+)\.txt$/.exec(note ?? "")?.[1] ?? "";
    expect(badgesSeen(id)).not.toBeNull();
    expect(new File(Paths.document, note ?? "").exists).toBe(true);
    forgetPersonFiles(id);
    expect(new File(Paths.document, note ?? "").exists).toBe(false);
    rememberPerson(id);
  });

  // Round one, H3: it is kept as shown once its window is up, never as it is asked for.
  it("a window the phone never put up is not kept as shown: the badge is told next time", async () => {
    const list = earned("early_bird", 1);
    await openAchievements(withBadges(list).ask);
    await screen.findByText("New badge");
    await screen.unmount();
    forgetBadgesHere();
    await openAchievements(withBadges(list).ask);
    await screen.findByText("New badge");
    await cameUp();
    await screen.unmount();
    // The app was closed with the box up: it was seen.
    forgetBadgesHere();
    await openAchievements(withBadges(list).ask);
    expect(await screen.findByLabelText(/^Early Bird, Bronze/)).toBeTruthy();
    await settle(600);
    expect(screen.queryByText("New badge")).toBeNull();
  });

  // Round one, L2: the day is the server's, whatever the phone's clock says.
  it.each([
    ["two days ahead, a badge of an hour ago is told", -48, 49, true],
    ["a month behind, a badge of twenty days ago is not news", 720, -240, false],
  ])("on a phone with a clock %s", async (_name, serverAheadHours, earnedHoursAgo, told) => {
    const asOf = new Date(Date.now() + serverAheadHours * 3_600_000).toISOString();
    await openAchievements(server({ [ACHIEVEMENTS_READS.badges]: ok({ ...listOf(earned("early_bird", earnedHoursAgo)), asOf }) }).ask);
    expect(await screen.findByLabelText(/^Early Bird, Bronze/)).toBeTruthy();
    await settle(600);
    expect(screen.queryAllByText("New badge")).toHaveLength(told ? 1 : 0);
  });

  // Round one, H3: the badges are read again as the app comes back, whatever is open then (a visit marked at the front desk).
  describe("while something else is open it waits until that has left the screen", () => {
    const RUN = { runId: "7d9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", name: "Tempo Run", startedAt: "2026-10-20T01:30:00.000Z", day: "2026-10-20", value: 1660, before: 1702 };
    const MEDAL = "Fastest 5K, 27:40";
    // The page under the box has a Close of its own.
    const closeBox = async () => {
      const box = screen.getAllByTestId("sheet-box").at(-1);
      if (box === undefined) throw new Error("no box open");
      await fireEvent.press(within(box).getByRole("button", { name: "Close" }));
    };
    const cases: [what: string, open: () => Promise<void>, close: () => Promise<void>][] = [
      ["a running record's box", async () => { await fireEvent.press(await screen.findByLabelText(MEDAL)); }, closeBox],
      ["a run's own page", async () => {
        await fireEvent.press(await screen.findByLabelText(MEDAL));
        await fireEvent.press(await screen.findByRole("button", { name: "Open Tempo Run" }));
        await screen.findByTestId("close-Run", {}, { timeout: 3000 });
      }, async () => { await fireEvent.press(screen.getByTestId("close-Run")); }],
      ["a badge's box", async () => { await fireEvent.press(await screen.findByLabelText(/^Workouts, Bronze/)); }, closeBox],
    ];
    it.each(cases)("%s", async (_what, open, close) => {
      let reached = false;
      await openAchievements(
        server({
          [ACHIEVEMENTS_READS.badges]: () => ({ status: 200, body: listOf(rows("workouts", 1, 9), reached ? earned("gym_visits", 0) : rows("gym_visits", 0, 9)) }),
          [ACHIEVEMENTS_READS.records]: ok({ k1: null, mile: null, k5: RUN, k10: null, longest: null }),
        }).ask,
      );
      await settle(600);
      await open();
      reached = true;
      await back();
      await settle(100);
      expect(screen.queryByText("New badge")).toBeNull();
      await close();
      // Not in the press that closes it: an iPhone asked for a window while another is closing never shows it.
      expect(screen.queryByText("New badge")).toBeNull();
      expect(await screen.findByText("New badge", {}, { timeout: 3000 })).toBeTruthy();
      expect(screen.getByText("You visited your gym or studio on 10 days.")).toBeTruthy();
    });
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
    await fireEvent.press(screen.getByRole("button", { name: "Open Tempo Run" }));
    // The run's page is asked for once the box has left, never in the press that closes it: an iPhone would not show it.
    expect(screen.queryByText("Your record")).toBeNull();
    expect(screen.queryByTestId("close-Run")).toBeNull();
    expect(await screen.findByTestId("close-Run", {}, { timeout: 3000 })).toBeTruthy();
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
    expect(await screen.findByLabelText("Workouts, Bronze. 10 of 10 to Silver.")).toBeTruthy();
    expect(await screen.findByText("Your running records couldn’t load.")).toBeTruthy();
    expect(screen.queryByTestId("running-shelf")).toBeNull();
    fails = false;
    await fireEvent.press(screen.getByRole("button", { name: "Load your running records again" }));
    expect(await screen.findByTestId("running-shelf")).toBeTruthy();
  });
});


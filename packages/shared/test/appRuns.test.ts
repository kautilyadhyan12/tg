// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): the rules both sides read. The first block is the
// job's worst thing, a run counted twice (`mostlyOverlaps`), over every class of case; then which sessions are runs,
// which distance and calories are a run's, and what the phone sends.
import { describe, expect, it } from "vitest";
import {
  APP_RUN_LEAST_MS,
  HC_RUNNING,
  HC_RUNNING_TREADMILL,
  HC_SEGMENT_PAUSE,
  RUN_MAX_ELAPSED_MS,
  RUN_MAX_POINTS,
  appDistanceTaken,
  appKcalTaken,
  appNameOf,
  appRunName,
  appRunParts,
  appRunsInOrder,
  appTotalOf,
  evenlyAtMost,
  isAppRun,
  mostlyOverlaps,
  phoneAppRunSchema,
  phoneAppSessionSchema,
  readAppSessions,
  saveAppRunRequestSchema,
  type AppSpan,
  type PhoneAppRun,
} from "../src/index.js";

const MIN = 60_000;

describe("the worst thing: two runs that are one run", () => {
  // [name, a start, a end, b start, b end, one run?] in minutes.
  it.each<[string, number, number, number, number, boolean]>([
    ["the same times exactly", 0, 30, 0, 30, true],
    ["two apps' copies a few seconds apart", 0, 30, 0.07, 29.9, true],
    ["a watch started a minute before the phone", 0, 31, 1, 31, true],
    // Round one, H1: a short run inside a long one is two runs, so neither takes the other's place.
    ["a short run inside a long one (KWAZO's 10 minutes inside the watch's hour): two runs", 0, 60, 20, 30, false],
    ["a warm-up recorded in KWAZO inside the watch's hour (3 minutes): two runs", 0, 60, 2, 5, false],
    ["KWAZO's 25 minutes inside the watch's hour: two runs", 0, 60, 10, 35, false],
    ["the watch ran ten minutes longer at each end of KWAZO's half hour: one run", 0, 50, 10, 40, true],
    ["half of the longer one shared", 0, 30, 15, 45, true],
    ["just under half of the longer one shared", 0, 30, 15.1, 45.1, false],
    ["half of the shorter one shared, a third of the longer: two runs", 0, 20, 10, 40, false],
    ["five minutes shared between two half-hour runs", 0, 30, 25, 55, false],
    ["one straight after the other", 0, 30, 30, 50, false],
    ["a gap between them", 0, 30, 40, 60, false],
    ["the other way round: b before a", 40, 60, 0, 30, false],
    ["a run of no length inside another", 10, 10, 0, 30, false],
    ["a run of no length beside another", 0, 30, 30, 30, false],
  ])("%s", (_name, a0, a1, b0, b1, one) => {
    expect(mostlyOverlaps(a0 * MIN, a1 * MIN, b0 * MIN, b1 * MIN)).toBe(one);
    // The same whichever is asked first.
    expect(mostlyOverlaps(b0 * MIN, b1 * MIN, a0 * MIN, a1 * MIN)).toBe(one);
  });

  it("the phone sends a run with its route before another app's copy without one, so the first kept is the one with the map", () => {
    const garmin = { id: "g", route: "none" as const, startMs: 0 };
    const strava = { id: "s", route: "data" as const, startMs: 4000 };
    const older = { id: "o", route: "none" as const, startMs: -86_400_000 };
    expect(appRunsInOrder([garmin, older, strava]).map((s) => s.id)).toEqual(["s", "o", "g"]);
    // A route Android asks about run by run is no route here.
    expect(appRunsInOrder([{ id: "c", route: "consent" as const, startMs: 0 }, { id: "n", route: "none" as const, startMs: -1 }]).map((s) => s.id)).toEqual(["n", "c"]);
  });
});

describe("which sessions are runs", () => {
  const own = "com.aihomegym.dev.feature2";
  const session = { type: HC_RUNNING, app: "com.garmin.android.apps.connectmobile", startMs: 0, endMs: 30 * MIN };
  it.each<[string, Partial<typeof session>, boolean]>([
    ["a run from Garmin Connect", {}, true],
    ["a treadmill run", { type: HC_RUNNING_TREADMILL }, true],
    ["a walk (40d)", { type: 79 }, false],
    ["a hike", { type: 37 }, false],
    ["a bike ride", { type: 8 }, false],
    ["a workout of an unknown kind", { type: 0 }, false],
    ["one this app wrote itself", { app: own }, false],
    ["a watch started by mistake: 59 seconds", { endMs: APP_RUN_LEAST_MS - 1000 }, false],
    ["exactly a minute", { endMs: APP_RUN_LEAST_MS }, true],
    ["a whole day", { endMs: RUN_MAX_ELAPSED_MS }, true],
    ["longer than a day", { endMs: RUN_MAX_ELAPSED_MS + 1 }, false],
    ["one that ends before it starts", { startMs: 10 * MIN, endMs: 0 }, false],
  ])("%s", (_name, over, run) => {
    expect(isAppRun({ ...session, ...over }, own)).toBe(run);
  });
});

describe("a run's total from what its app wrote (distance, active calories)", () => {
  const start = 1_000 * MIN;
  const end = start + 30 * MIN;
  // Shapes apps write: one total for the activity (Garmin Connect's activity distance), pieces a minute long (a phone's
  // step distance), all-day buckets that reach outside the run, the same total written twice.
  const minutePieces = (each: number): AppSpan[] => Array.from({ length: 30 }, (_, i): AppSpan => [start + i * MIN, start + (i + 1) * MIN, each]);
  it.each<[string, AppSpan[], number | null]>([
    ["nothing written", [], null],
    ["one total over the whole run", [[start, end, 5012]], 5012],
    ["one total, written a few seconds off at each end", [[start + 2000, end - 3000, 5012]], 5012],
    ["one total and its minute pieces (both kept by one app): the total, never both added", [[start, end, 5000], ...minutePieces(170)], 5000],
    ["the same total written twice: once", [[start, end, 5000], [start, end, 5000]], 5000],
    ["two totals over the run: the larger", [[start, end, 4800], [start + 1000, end, 5000]], 5000],
    ["minute pieces only: added up", minutePieces(166), 4980],
    ["pieces over the same minutes twice: each minute once", [...minutePieces(100), ...minutePieces(100)], 3000],
    ["pieces over under half the run: not trusted", minutePieces(160).slice(0, 14), null],
    // Round one, H2: pieces over half the run are half its distance, never taken as its whole.
    ["pieces over half the run: half its distance, so none", minutePieces(160).slice(0, 15), null],
    ["pieces over 27 of its 30 minutes: added up", minutePieces(160).slice(0, 27), 4320],
    ["pieces over 26 of its 30 minutes: not trusted", minutePieces(160).slice(0, 26), null],
    // A run from 07:07 to 07:37 written in 15-minute buckets on the clock: those at 07:00 and 07:30 reach outside it.
    ["15-minute buckets on the clock around the run: one inside, half the run, so none", [[start - 7 * MIN, start + 8 * MIN, 1200], [start + 8 * MIN, start + 23 * MIN, 2500], [start + 23 * MIN, start + 38 * MIN, 1300]], null],
    ["an all-day bucket reaching outside the run: another day's count, never this run's", [[start - 60 * MIN, end + 60 * MIN, 9000]], null],
    ["a bucket that starts before the run and ends inside it, beside the run's own total", [[start - 15 * MIN, start + 15 * MIN, 700], [start, end, 5000]], 5000],
    ["a negative amount is nothing", [[start, end, -5]], null],
    ["a span that ends before it begins", [[end, start, 5000]], null],
  ])("%s", (_name, spans, total) => {
    const got = appTotalOf(spans, start, end);
    if (total === null) expect(got).toBeNull();
    else expect(got).toBeCloseTo(total, 6);
  });
  it("a run of no length has none", () => {
    expect(appTotalOf([[start, start, 10]], start, start)).toBeNull();
  });
  it("pieces written only while moving cover its moving time: a run paused five minutes is added up", () => {
    const moving = minutePieces(160).filter(([from]) => from < start + 10 * MIN || from >= start + 15 * MIN);
    expect(appTotalOf(moving, start, end, 25 * MIN)).toBe(4000);
    // Over the whole half hour, the same pieces are not enough.
    expect(appTotalOf(moving, start, end)).toBeNull();
  });
});

describe("what is believed of a watch's numbers", () => {
  it.each<[string, number | null, number, boolean]>([
    ["5 km in thirty minutes", 5000, 1800, true],
    ["no distance", null, 1800, false],
    ["nothing", 0, 1800, false],
    ["50 km in thirty minutes", 50_000, 1800, false],
    ["a marathon in 2:01", 42_195, 7260, true],
    ["a marathon in 1:50: faster than anybody", 42_195, 6600, false],
    ["a distance with no time", 5000, 0, false],
    ["more than anybody runs in a day", 500_001, 86_400, false],
  ])("distance: %s", (_name, metres, movingS, taken) => {
    expect(appDistanceTaken(metres, movingS)).toBe(taken);
  });
  it.each<[string, number | null, number, boolean]>([
    ["380 kcal in thirty minutes", 380, 1800, true],
    ["none", null, 1800, false],
    ["nothing", 0, 1800, false],
    ["30 a minute", 900, 1800, true],
    ["more than 30 a minute", 901, 1800, false],
    ["calories with no time", 50, 0, false],
  ])("calories: %s", (_name, kcal, movingS, taken) => {
    expect(appKcalTaken(kcal, movingS)).toBe(taken);
  });
});

describe("names", () => {
  it.each<[string, string | null, boolean, string]>([
    ["the app's own title", "Guwahati Running", false, "Guwahati Running"],
    ["spaces around and inside", "  Morning   tempo \n", false, "Morning tempo"],
    ["no title outside", null, false, "Evening Run"],
    ["an empty title", "   ", false, "Evening Run"],
    ["no title on a treadmill", null, true, "Treadmill Run"],
    ["a title past 60 letters", "x".repeat(80), false, `${"x".repeat(59)}…`],
    ["a NUL in it", "Run\u0000 club", false, "Run club"],
  ])("a run's name: %s", (_name, title, treadmill, name) => {
    expect(appRunName(title, treadmill, "Evening Run")).toBe(name);
    expect(appRunName(title, treadmill, "Evening Run").length).toBeLessThanOrEqual(60);
  });
  it.each<[string, string, string | null, string]>([
    ["Android's own name", "com.garmin.android.apps.connectmobile", "Garmin Connect", "Garmin Connect"],
    ["Android's name, with its own letters", "com.example.watch", "Amazfit Zepp™", "Amazfit Zepp™"],
    ["no name from Android, a well-known app", "com.sec.android.app.shealth", null, "Samsung Health"],
    ["no name from Android, an app nobody listed", "com.example.newwatch", null, "Google Health Connect"],
    ["an empty name from Android", "com.strava", "  ", "Strava"],
  ])("an app's name: %s", (_name, app, androidName, name) => {
    expect(appNameOf(app, androidName)).toBe(name);
  });
});

describe("evenlyAtMost", () => {
  it("keeps a short list whole, and a long one evenly with its first and last", () => {
    expect(evenlyAtMost([1, 2, 3], 5)).toEqual([1, 2, 3]);
    const list = Array.from({ length: 101 }, (_, i) => i);
    const kept = evenlyAtMost(list, 11);
    expect(kept).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(evenlyAtMost(list, 1)).toEqual([0]);
    expect(evenlyAtMost(list, 0)).toEqual([]);
  });
});

describe("what the phone sends for a run", () => {
  const start = Date.UTC(2026, 11, 2, 6, 0, 0);
  const end = start + 30 * MIN;
  const run = (over: Partial<PhoneAppRun> = {}): PhoneAppRun => ({
    id: "hc-1",
    app: "com.strava",
    appName: "Strava",
    type: HC_RUNNING,
    title: "Morning Run",
    startMs: start,
    endMs: end,
    route: "data",
    points: [
      [start + 2000, 26.1, 91.7, 4],
      [start, 26.1, 91.7, 3],
      [start + 2000, 26.2, 91.8, 4],
      [start + 4000, 91, 91.7, 4],
      [end + 5000, 26.1, 91.7, 4],
      [start + 6000, 26.1001, 91.7, null],
    ],
    segments: [
      [start + 10 * MIN, start + 11 * MIN, HC_SEGMENT_PAUSE],
      [start + 20 * MIN, start + 21 * MIN, 44],
    ],
    heart: [
      [start + 1000, 120],
      [start + 1000, 121],
      [start + 2000, 20],
      [start + 3000, 140.4],
      [end + 1000, 150],
    ],
    distance: [[start, end, 5003.6]],
    kcal: [[start, end, 380.4]],
    ...over,
  });

  it("puts every list in order, inside the run, one entry a moment, within the save's limits", () => {
    const parts = appRunParts(run());
    expect(parts.startedAt).toBe(new Date(start).toISOString());
    expect(parts.elapsedMs).toBe(30 * MIN);
    // The place off the Earth and the one after the run are left out; the second at 2 s is the same moment again.
    expect(parts.points).toEqual([
      [0, 26.1, 91.7, 3],
      [2000, 26.1, 91.7, 4],
      [6000, 26.1001, 91.7, null],
    ]);
    // A pause is a pause; a rest between intervals is part of the run.
    expect(parts.pauses).toEqual([[10 * MIN, 11 * MIN]]);
    // A reading no heart beats at is left out, as is one after the run; the rest whole beats a minute.
    expect(parts.heart).toEqual([
      [1000, 120],
      [3000, 140],
    ]);
    expect(parts.distanceM).toBe(5004);
    expect(parts.kcal).toBe(380);
    expect(parts.treadmill).toBe(false);
  });

  it("a watch that writes its distance only while moving: the pauses are left out of what the pieces must cover", () => {
    // A minute piece for each of 30 minutes but the five paused; 25 of 30 is under nine tenths of the run.
    const pieces: AppSpan[] = Array.from({ length: 30 }, (_, i): AppSpan => [start + i * MIN, start + (i + 1) * MIN, 160]).filter(([from]) => from < start + 10 * MIN || from >= start + 15 * MIN);
    const paused = run({ segments: [[start + 10 * MIN, start + 15 * MIN, HC_SEGMENT_PAUSE]], distance: pieces, kcal: [] });
    expect(appRunParts(paused).distanceM).toBe(4000);
    expect(appRunParts({ ...paused, segments: [] }).distanceM).toBeNull();
  });

  it("a treadmill run sends no route, whatever came with it", () => {
    const parts = appRunParts(run({ type: HC_RUNNING_TREADMILL }));
    expect(parts.treadmill).toBe(true);
    expect(parts.points).toEqual([]);
  });

  it("a single place is no route", () => {
    expect(appRunParts(run({ points: [[start, 26.1, 91.7, 3]] })).points).toEqual([]);
  });

  it("a route longer than a save takes is thinned evenly, its first and last kept", () => {
    const many: PhoneAppRun["points"] = Array.from({ length: RUN_MAX_POINTS + 5000 }, (_, i) => [start + i * 40, 26.1 + i * 1e-6, 91.7, 5]);
    const parts = appRunParts(run({ points: many, endMs: start + many.length * 40 }));
    expect(parts.points.length).toBe(RUN_MAX_POINTS);
    expect(parts.points[0]?.[0]).toBe(0);
  });

  it("what it makes is a save the server takes", () => {
    const parts = appRunParts(run());
    const body = { runId: "8f9e6a4e-2b51-4c8a-9d7e-3a1f5b6c7d80", name: "Morning Run", app: { id: "com.strava", name: "Strava" }, ...parts };
    expect(saveAppRunRequestSchema.safeParse(body).success).toBe(true);
  });
});

describe("what the phone's Android code hands over is read, never trusted", () => {
  const session = { id: "hc-1", app: "com.strava", appName: null, type: 56, title: null, startMs: 0, endMs: 1_800_000, route: "none" };
  it("takes a session as Health Connect lists it", () => {
    expect(readAppSessions([session])).toEqual({ sessions: [session], unread: false });
  });
  it.each<[string, Record<string, unknown>]>([
    ["no id", { id: "" }],
    ["a route state it does not know", { route: "maybe" }],
    ["a time that is no number", { startMs: Number.NaN }],
    ["a kind that is no whole number", { type: 56.5 }],
  ])("refuses %s", (_name, over) => {
    expect(phoneAppSessionSchema.safeParse({ ...session, ...over }).success).toBe(false);
  });
  // 40f, L5: one session the phone cannot read took every other run with it.
  it("one session that cannot be read never holds up the others, and is said", () => {
    const other = { ...session, id: "hc-2" };
    expect(readAppSessions([{ ...session, id: "" }, other])).toEqual({ sessions: [other], unread: true });
  });
  it("a title or an app's name longer than any is cut, never a reason to refuse the run", () => {
    const read = readAppSessions([{ ...session, title: "x".repeat(2500), appName: "y".repeat(300) }]);
    expect(read?.unread).toBe(false);
    expect([read?.sessions[0]?.title?.length, read?.sessions[0]?.appName?.length]).toEqual([2000, 200]);
  });
  it.each([null, undefined, "sessions", { length: 1 }])("%j is no list at all", (raw) => {
    expect(readAppSessions(raw)).toBeNull();
  });
  it("refuses a run whose heart rate is no list", () => {
    expect(phoneAppRunSchema.safeParse({ ...session, points: [], segments: [], heart: "120", distance: [], kcal: [] }).success).toBe(false);
  });
});

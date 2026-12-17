// Runs and gym workouts from Apple Health (ROADMAP Stage 5 41f-i): which of Apple's kinds are brought in, as what, the
// pauses, the app's name, and that what the iPhone makes of a workout is a save the server takes. Apple's kinds and their
// numbers are its iPhone SDK's: the Mac's check (`apps/mobile/modules/apple-health/check/ios/main.swift`) compiles each
// name against it, and fails on any kind the SDK has that APPLE_KINDS lacks.
import { describe, expect, it } from "vitest";
import {
  APPLE_EVENTS,
  APPLE_KINDS,
  APPLE_OWN_APP,
  HC_RUNNING,
  HC_RUNNING_TREADMILL,
  HC_SEGMENT_PAUSE,
  appGymKindName,
  appIdSchema,
  appRunParts,
  appTotalOf,
  appWorkoutName,
  appWorkoutParts,
  appleAppOf,
  appleKindOf,
  applePauses,
  appleRunOf,
  appleSessionOf,
  appleWeighInsOf,
  appNameOf,
  isAppGymWorkout,
  isAppRun,
  phoneAppRunSchema,
  phoneAppSessionSchema,
  phoneAppleWeighInsSchema,
  phoneAppleWholeSchema,
  phoneAppleWorkoutsSchema,
  phoneWeighInsSchema,
  weighInFromAppSchema,
  saveAppRunRequestSchema,
  saveAppWorkoutRequestSchema,
  type AppleKindName,
  type PhoneAppleWhole,
} from "../src/index.js";

const MIN = 60_000;

describe("which of Apple's kinds come in, and as what (every kind Apple's SDK has)", () => {
  /** Every one of Apple's kinds, as a run, a gym workout named as the screens name it, or passed over. Written from Apple's
   *  own list of workouts (its Workout app and HKWorkoutActivityType's documentation), never from the code's own table:
   *  "run", "passed" (over), or the gym workout's name. */
  const EXPECTED: Record<AppleKindName, string> = {
    americanFootball: "passed",
    archery: "passed",
    australianFootball: "passed",
    badminton: "passed",
    baseball: "passed",
    basketball: "passed",
    bowling: "passed",
    boxing: "passed",
    climbing: "passed",
    cricket: "passed",
    crossTraining: "Cross training",
    curling: "passed",
    cycling: "Indoor cycling",
    dance: "passed",
    danceInspiredTraining: "passed",
    elliptical: "Elliptical",
    equestrianSports: "passed",
    fencing: "passed",
    fishing: "passed",
    functionalStrengthTraining: "Functional strength training",
    golf: "passed",
    gymnastics: "passed",
    handball: "passed",
    hiking: "passed",
    hockey: "passed",
    hunting: "passed",
    lacrosse: "passed",
    martialArts: "passed",
    mindAndBody: "passed",
    mixedMetabolicCardioTraining: "Mixed cardio",
    paddleSports: "passed",
    play: "passed",
    preparationAndRecovery: "passed",
    racquetball: "passed",
    rowing: "Rowing machine",
    rugby: "passed",
    running: "run",
    sailing: "passed",
    skatingSports: "passed",
    snowSports: "passed",
    soccer: "passed",
    softball: "passed",
    squash: "passed",
    stairClimbing: "Stair climber",
    surfingSports: "passed",
    swimming: "passed",
    tableTennis: "passed",
    tennis: "passed",
    trackAndField: "passed",
    traditionalStrengthTraining: "Strength training",
    volleyball: "passed",
    walking: "passed",
    waterFitness: "passed",
    waterPolo: "passed",
    waterSports: "passed",
    wrestling: "passed",
    yoga: "Yoga",
    barre: "Barre",
    coreTraining: "Core training",
    crossCountrySkiing: "passed",
    downhillSkiing: "passed",
    flexibility: "Stretching",
    highIntensityIntervalTraining: "HIIT",
    jumpRope: "passed",
    kickboxing: "passed",
    pilates: "Pilates",
    snowboarding: "passed",
    stairs: "passed",
    stepTraining: "Step training",
    wheelchairWalkPace: "passed",
    wheelchairRunPace: "passed",
    taiChi: "passed",
    mixedCardio: "Mixed cardio",
    handCycling: "passed",
    discSports: "passed",
    fitnessGaming: "passed",
    cardioDance: "passed",
    socialDance: "passed",
    pickleball: "passed",
    cooldown: "passed",
    swimBikeRun: "passed",
    transition: "passed",
    underwaterDiving: "passed",
    other: "Workout",
  };

  it("names every kind Apple lists, and no other", () => {
    expect(Object.keys(APPLE_KINDS).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.entries(EXPECTED))("%s, marked indoors, is %s", (name, expected) => {
    const kind = appleKindOf(APPLE_KINDS[name as AppleKindName], true);
    if (expected === "passed") {
      expect(kind).toBeNull();
    } else if (expected === "run") {
      expect(kind).toEqual({ type: HC_RUNNING_TREADMILL, title: null });
    } else {
      expect(kind).not.toBeNull();
      // A gym kind the server takes, named as the screens name it.
      expect(appGymKindName(kind?.type ?? -1)).not.toBeNull();
      expect(appWorkoutName(kind?.title ?? null, kind?.type ?? -1)).toBe(expected);
    }
  });

  it("a run is a run outside unless its app said indoors, and a treadmill run only where it did", () => {
    expect(appleKindOf(APPLE_KINDS.running, null)).toEqual({ type: HC_RUNNING, title: null });
    expect(appleKindOf(APPLE_KINDS.running, false)).toEqual({ type: HC_RUNNING, title: null });
    expect(appleKindOf(APPLE_KINDS.running, true)).toEqual({ type: HC_RUNNING_TREADMILL, title: null });
  });

  it("a ride or a row is a gym workout only where its app said indoors: outside, or unsaid, it waits for 40e", () => {
    for (const kind of [APPLE_KINDS.cycling, APPLE_KINDS.rowing]) {
      expect(appleKindOf(kind, false)).toBeNull();
      expect(appleKindOf(kind, null)).toBeNull();
      expect(appleKindOf(kind, true)).not.toBeNull();
    }
  });

  it("every other gym kind comes in whatever its app said of indoors", () => {
    for (const [name, expected] of Object.entries(EXPECTED)) {
      if (expected === "passed" || expected === "run" || name === "cycling" || name === "rowing") continue;
      const kind = APPLE_KINDS[name as AppleKindName];
      expect(appleKindOf(kind, null)).toEqual(appleKindOf(kind, true));
      expect(appleKindOf(kind, false)).toEqual(appleKindOf(kind, true));
    }
  });

  it.each([0, 81, 85, 2999, 3001, -1, 1e9, 37.5, Number.NaN])("a number Apple has no kind for (%s) is passed over", (kind) => {
    expect(appleKindOf(kind, true)).toBeNull();
  });
});

describe("the pauses, from the workout's events", () => {
  const { pause, resume, motionPaused, motionResumed, lap, marker, segment, pauseOrResumeRequest } = APPLE_EVENTS;
  const at = (kind: number, ms: number): [number, number, number] => [kind, ms, ms];
  it.each<[string, [number, number, number][], [number, number][]]>([
    ["none", [], []],
    ["paused and resumed by the person", [at(pause, 10), at(resume, 20)], [[10, 20]]],
    ["paused and resumed by the watch", [at(motionPaused, 10), at(motionResumed, 20)], [[10, 20]]],
    ["two pauses", [at(pause, 10), at(resume, 20), at(pause, 40), at(resume, 45)], [[10, 20], [40, 45]]],
    ["handed over out of order", [at(resume, 20), at(pause, 10)], [[10, 20]]],
    ["the person pausing inside the watch's pause: one pause, until both resumed", [at(motionPaused, 10), at(pause, 12), at(motionResumed, 15), at(resume, 20)], [[10, 20]]],
    ["the watch's pause running past the person's resume", [at(pause, 10), at(motionPaused, 15), at(resume, 18), at(motionResumed, 25)], [[10, 25]]],
    ["a pause never resumed lasts to the end", [at(pause, 50)], [[50, 100]]],
    ["a resume with no pause is nothing", [at(resume, 30)], []],
    ["a second pause before the resume is one pause", [at(pause, 10), at(pause, 15), at(resume, 20)], [[10, 20]]],
    ["laps, markers, segments and a request to pause are no pauses", [at(lap, 10), at(marker, 20), [segment, 30, 60], at(pauseOrResumeRequest, 70)], []],
    ["a kind Apple adds later is no pause", [at(99, 10), at(resume, 20)], []],
    ["a pause before the start is cut to the start", [at(pause, -10), at(resume, 5)], [[0, 5]]],
    ["a pause past the end is cut to the end", [at(pause, 90), at(resume, 130)], [[90, 100]]],
    ["a pause wholly outside the workout is dropped", [at(pause, 120), at(resume, 130)], []],
    ["a pause of no time is dropped", [at(pause, 40), at(resume, 40)], []],
    ["a time that is no number is left out", [[pause, Number.NaN, 0], at(pause, 10), at(resume, 20)], [[10, 20]]],
  ])("%s", (_name, events, pauses) => {
    expect(applePauses(events, 0, 100)).toEqual(pauses);
  });
});

describe("the app a workout came from", () => {
  /** iPhone bundle ids as Apple's App Store search listed them on 2026-12-13 (itunes.apple.com/search), never typed from
   *  memory, with each app's name there. Hyphens, parts that begin with a capital or a team's id, and no dot at all. */
  const FROM_THE_STORE: [string, string][] = [
    ["com.strava.stravaride", "Strava"],
    ["com.nike.nikeplus-gps", "Nike Run Club"],
    ["com.garmin.connect.mobile", "Garmin Connect"],
    ["fi.polar.polarflow", "Polar Flow"],
    ["com.sports-tracker.suunto.iphone", "Suunto"],
    ["RunKeeperPro", "ASICS Runkeeper"],
    ["Q5AWL8WCY6.iMapMyRun", "Map My Run"],
    ["at.runtastic.gpssportapp", "adidas Running"],
    ["com.coros.coros", "COROS"],
    ["com.huami.watch", "Zepp"],
    ["HM.wristband", "Zepp Life"],
    ["com.fitbit.FitbitMobile", "Google Health (Fitbit)"],
    ["com.Peloton.PelotonApp", "Peloton"],
    ["com.WahooFitness.FisicaFitness", "Wahoo"],
    ["com.whoop.iphone", "WHOOP"],
    ["com.ouraring.oura", "Oura"],
    ["com.samsung.health", "Samsung Health"],
    ["com.runbuddy.prod", "Runna"],
    ["de.komoot.berlinbikeapp", "komoot"],
    ["com.alltrails.AllTrails", "AllTrails"],
  ];

  it.each(FROM_THE_STORE)("%s is sent as itself, with its name, and the server takes its id", (bundleId, name) => {
    expect(appleAppOf(bundleId, name, "iPhone17,1")).toEqual({ app: bundleId, appName: name });
    expect(appIdSchema.safeParse(bundleId).success).toBe(true);
  });

  it.each<[string | null, string, string]>([
    ["Watch7,3", "Kd's Apple Watch", "Apple Watch"],
    ["iPhone17,1", "Kd's iPhone", "iPhone"],
    [null, "Kd's Apple Watch", "Apple Health"],
    ["iPad16,3", "Kd's iPad", "Apple Health"],
  ])("Apple's own source on a %s is sent as Apple's, never with the device's id or the name the person gave it", (device, sourceName, shown) => {
    const got = appleAppOf("com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B", sourceName, device);
    expect(got).toEqual({ app: APPLE_OWN_APP, appName: shown });
    expect(JSON.stringify(got)).not.toMatch(/81AE7B4D|Kd/);
    expect(appIdSchema.safeParse(got.app).success).toBe(true);
  });

  // 41f-ii: a weight typed in Apple's Health app is saved by the Health app itself, "com.apple.Health", named "Health".
  it("Apple's Health app is sent as Apple's own, named Apple Health, whatever device it ran on", () => {
    expect(appleAppOf("com.apple.Health", "Health", "iPhone17,1")).toEqual({ app: APPLE_OWN_APP, appName: "Apple Health" });
    expect(appleAppOf("com.apple.Health", "Health", null)).toEqual({ app: APPLE_OWN_APP, appName: "Apple Health" });
  });

  it("an app with no name is said as Apple Health", () => {
    expect(appleAppOf("com.strava.stravaride", "  \u0000 ", null)).toEqual({ app: "com.strava.stravaride", appName: "Apple Health" });
  });

  it("an app named like Apple's is not Apple's", () => {
    expect(appleAppOf("com.apple.healthy", "Fake", "Watch7,3").app).toBe("com.apple.healthy");
    expect(appleAppOf("evil.com.apple.health", "Fake", "Watch7,3").app).toBe("evil.com.apple.health");
  });

  it.each(["com.garmin.android.apps.connectmobile", "com.strava", "fi.polar.polarflow", "com.sec.android.app.shealth"])(
    "an Android package (%s) is still taken",
    (id) => {
      expect(appIdSchema.safeParse(id).success).toBe(true);
    },
  );

  it.each(["", "ab", "com..strava", ".com.strava", "com.strava.", "com strava", "com/strava", "com.strava\u0000", "com.stráva", "x".repeat(256), "a.b;DROP"])(
    "refuses %j as an app's id",
    (id) => {
      expect(appIdSchema.safeParse(id).success).toBe(false);
    },
  );
});

describe("a workout from Apple Health, as both phones' rules read it", () => {
  const start = Date.UTC(2026, 11, 12, 6, 30);
  const head = { id: "C1D2E3F4-0000-4000-8000-000000000001", app: "com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B", appName: "Kd's Apple Watch", device: "Watch7,3", kind: APPLE_KINDS.running, indoor: false, startMs: start, endMs: start + 32 * MIN, route: true };
  const whole = (over: Partial<PhoneAppleWhole> = {}): PhoneAppleWhole => ({
    ...head,
    points: Array.from({ length: 200 }, (_, i): [number, number, number, number | null] => [start + i * 9000, 51.5 + i * 0.00004, -0.12, 5]),
    events: [[APPLE_EVENTS.pause, start + 10 * MIN, start + 10 * MIN], [APPLE_EVENTS.resume, start + 12 * MIN, start + 12 * MIN]],
    heart: Array.from({ length: 100 }, (_, i): [number, number] => [start + i * 18_000, 140 + (i % 10)]),
    distance: Array.from({ length: 30 }, (_, i): [number, number, number] => [start + i * MIN, start + (i + 1) * MIN, 160]),
    kcal: [],
    distanceM: 5000,
    kcalTotal: 320,
    ...over,
  });

  it("a run from an Apple Watch is a run, its route read with it", () => {
    const session = appleSessionOf(head);
    expect(session).toEqual({ id: head.id, app: APPLE_OWN_APP, appName: "Apple Watch", type: HC_RUNNING, title: null, startMs: start, endMs: start + 32 * MIN, route: "data" });
    expect(phoneAppSessionSchema.safeParse(session).success).toBe(true);
    expect(isAppRun(session ?? { type: -1, app: "", startMs: 0, endMs: 0 }, "com.kwazo.app")).toBe(true);
  });

  it("read whole, it is Android's run: its pauses as pause segments, Apple's totals taken first", () => {
    const run = appleRunOf(whole());
    expect(phoneAppRunSchema.safeParse(run).success).toBe(true);
    if (run === null) throw new Error("no run");
    expect(run.segments).toEqual([[start + 10 * MIN, start + 12 * MIN, HC_SEGMENT_PAUSE]]);
    expect(appTotalOf(run.distance, run.startMs, run.endMs)).toBe(5000);
    expect(appTotalOf(run.kcal, run.startMs, run.endMs)).toBe(320);
  });

  it("with no totals from Apple, its app's pieces are added up as on Android", () => {
    const run = appleRunOf(whole({ distanceM: null, kcalTotal: null, distance: Array.from({ length: 32 }, (_, i): [number, number, number] => [start + i * MIN, start + (i + 1) * MIN, 150]), events: [] }));
    if (run === null) throw new Error("no run");
    expect(appTotalOf(run.distance, run.startMs, run.endMs)).toBe(4800);
    expect(appTotalOf(run.kcal, run.startMs, run.endMs)).toBeNull();
  });

  it("what it makes is a save the server takes, sent as Apple's and named Apple Watch", () => {
    const run = appleRunOf(whole());
    if (run === null) throw new Error("no run");
    const body = { runId: "8f9e6a4e-2b51-4c8a-9d7e-3a1f5b6c7d80", name: "Morning Run", app: { id: run.app, name: run.appName ?? "" }, ...appRunParts(run) };
    const parsed = saveAppRunRequestSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.app).toEqual({ id: "com.apple.health", name: "Apple Watch" });
    expect(parsed.data?.pauses).toEqual([[10 * MIN, 12 * MIN]]);
  });

  it("a run with no route (Garmin Connect saves none in Apple Health) comes in without one", () => {
    const run = appleRunOf(whole({ app: "com.garmin.connect.mobile", appName: "Connect", device: null, route: false, points: [] }));
    expect(run?.route).toBe("none");
    expect(run?.points).toEqual([]);
    expect(appleSessionOf({ ...head, route: false })?.route).toBe("none");
  });

  it("a gym workout from Strava's iPhone app is a gym workout, and a save the server takes", () => {
    const w = whole({ app: "com.strava.stravaride", appName: "Strava", device: "iPhone17,1", kind: APPLE_KINDS.functionalStrengthTraining, indoor: null, route: false, points: [], distanceM: null, distance: [] });
    const run = appleRunOf(w);
    if (run === null) throw new Error("no workout");
    expect(isAppGymWorkout(run, "com.kwazo.app")).toBe(true);
    expect(isAppRun(run, "com.kwazo.app")).toBe(false);
    const parts = appWorkoutParts(run);
    const body = { workoutId: "8f9e6a4e-2b51-4c8a-9d7e-3a1f5b6c7d80", kind: run.type, name: appWorkoutName(run.title, run.type), app: { id: run.app, name: run.appName ?? "" }, ...parts };
    const parsed = saveAppWorkoutRequestSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.name).toBe("Functional strength training");
    expect(parsed.data?.app).toEqual({ id: "com.strava.stravaride", name: "Strava" });
  });

  it.each(["walking", "hiking", "swimming", "soccer", "dance", "cooldown"] as const)("a %s workout is never turned into a session", (name) => {
    expect(appleSessionOf({ ...head, kind: APPLE_KINDS[name] })).toBeNull();
    expect(appleRunOf(whole({ kind: APPLE_KINDS[name] }))).toBeNull();
  });

  it("KWAZO's own workouts are passed over, as on Android", () => {
    const session = appleSessionOf({ ...head, app: "com.kwazo.app", appName: "KWAZO", device: "iPhone17,1" });
    expect(session === null ? true : isAppRun(session, "com.kwazo.app")).toBe(false);
  });
});

describe("what the iPhone's code hands over is read, never trusted", () => {
  const one = { id: "A", app: "com.strava.stravaride", appName: "Strava", device: null, kind: 37, indoor: null, startMs: 0, endMs: 1_800_000, route: false };
  it("takes a workout as the iPhone lists it", () => {
    expect(phoneAppleWorkoutsSchema.safeParse([one]).success).toBe(true);
  });
  it.each<[string, Record<string, unknown>]>([
    ["no id", { id: "" }],
    ["a kind that is no whole number", { kind: 37.5 }],
    ["an indoors that is no yes or no", { indoor: "yes" }],
    ["a time that is no number", { startMs: "0" }],
    ["a route that is no yes or no", { route: "data" }],
    ["no app", { app: "" }],
  ])("refuses %s", (_name, over) => {
    expect(phoneAppleWorkoutsSchema.safeParse([{ ...one, ...over }]).success).toBe(false);
  });
  it("refuses a whole workout whose events are no list", () => {
    expect(phoneAppleWholeSchema.safeParse({ ...one, points: [], events: "pause", heart: [], distance: [], kcal: [], distanceM: null, kcalTotal: null }).success).toBe(false);
  });
});

// 41f-ii: the weighings an iPhone hands over, read through their schema and handed on as Android's are.
describe("weighings from Apple Health", () => {
  const at = Date.UTC(2026, 11, 13, 7, 5);
  it("each is handed on in Android's shape, from the app named as a workout's is; Apple's own never by its device's id or name", () => {
    const read = phoneAppleWeighInsSchema.parse([
      ["5E1C0A2B-0D9E-4F7A-8B6C-1D2E3F4A5B6C", at, 80.01, "com.withings.wiScaleNG", "Health Mate", null],
      ["6A7B8C9D-0E1F-4A2B-9C3D-4E5F6A7B8C9D", at + 1, 80.4, "com.apple.Health", "Health", "iPhone17,1"],
      ["7B8C9D0E-1F2A-4B3C-8D4E-5F6A7B8C9D0E", at + 2, 80.2, "com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B", "Kd's iPhone", "iPhone17,1"],
    ]);
    const handed = appleWeighInsOf(read);
    expect(handed).toEqual([
      ["5E1C0A2B-0D9E-4F7A-8B6C-1D2E3F4A5B6C", at, 80.01, "com.withings.wiScaleNG", "Health Mate"],
      ["6A7B8C9D-0E1F-4A2B-9C3D-4E5F6A7B8C9D", at + 1, 80.4, APPLE_OWN_APP, "Apple Health"],
      ["7B8C9D0E-1F2A-4B3C-8D4E-5F6A7B8C9D0E", at + 2, 80.2, APPLE_OWN_APP, "iPhone"],
    ]);
    expect(phoneWeighInsSchema.safeParse(handed).success).toBe(true);
    expect(JSON.stringify(handed)).not.toMatch(/81AE7B4D|Kd/);
  });

  // Round one, L3 (checked, not a fault): a scale's app with no name is "Apple Health", never Android's "Health Connect".
  it("a weighing from an app Apple names with nothing is from Apple Health", () => {
    const handed = appleWeighInsOf([["9D0E1F2A-3B4C-4D5E-8F6A-7B8C9D0E1F2A", at, 80.1, "com.example.scale", " \u0000 ", null]]);
    expect(handed).toEqual([["9D0E1F2A-3B4C-4D5E-8F6A-7B8C9D0E1F2A", at, 80.1, "com.example.scale", "Apple Health"]]);
    expect(appNameOf(handed[0]?.[3] ?? "", handed[0]?.[4] ?? null)).toBe("Apple Health");
  });

  it.each<[string, unknown]>([
    ["a row with five things (Android's)", [["5E1C0A2B", at, 80, "com.withings.wiScaleNG", "Health Mate"]]],
    ["a weight that is not a number", [["5E1C0A2B", at, "80", "com.withings.wiScaleNG", "Health Mate", null]]],
    ["a time that is not one", [["5E1C0A2B", "yesterday", 80, "com.withings.wiScaleNG", "Health Mate", null]]],
    ["no id", [["", at, 80, "com.withings.wiScaleNG", "Health Mate", null]]],
    ["more than a read holds", Array.from({ length: 2001 }, (_, i) => [`id-${String(i)}`, at, 80, "com.withings.wiScaleNG", "Health Mate", null])],
  ])("%s is not read", (_name, raw) => {
    expect(phoneAppleWeighInsSchema.safeParse(raw).success).toBe(false);
  });

  it("the server takes an iPhone app's id for a weighing, a hyphen or no dot as the App Store lists them, and still refuses what is no id", () => {
    const one = { id: "5e1c0a2b-0d9e-4f7a-8b6c-1d2e3f4a5b6c", measuredAt: new Date(at).toISOString(), weightKg: 80.01, appName: "Health Mate" };
    for (const app of ["com.withings.wiScaleNG", "com.sports-tracker.suunto.iphone", "RunKeeperPro", "com.apple.health", "com.qingniu.renpho"]) {
      expect(weighInFromAppSchema.safeParse({ ...one, app }).success, app).toBe(true);
    }
    for (const app of ["com.renpho; DROP TABLE", "com..renpho", "ab", ""]) {
      expect(weighInFromAppSchema.safeParse({ ...one, app }).success, app).toBe(false);
    }
  });
});

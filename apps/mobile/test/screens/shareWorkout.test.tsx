import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { OnboardingAnswers } from "@app/shared";
import { App } from "../../src/App";
import { libraryFile } from "../../src/library/files";
import type { Ask } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, tokens, type Reply } from "../kit";

// Share a workout (ROADMAP Stage 5 39b), through the whole app: Today's Recent Activity, a past workout's page, its Share
// button, and the Share page's three cards (Your photo, Sticker, Whole workout). The worst thing it could do to a real
// person: say something false about their workout, above all a form score on a workout they counted by hand (Kd,
// 2026-12-06). Then: every number is the page's own, the muscles are the person's own figure's, and the whole workout
// lists every exercise, made into a picture on the phone and handed to the phone's own share list.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const { shots } = jest.requireMock<{ shots: { made: { view: unknown; options: { format: string; width: number; height: number } }[]; fails: boolean } }>("react-native-view-shot");
const PUSH = "8d1b5b8e-1c3e-4f53-9d0e-8a9c2b1f0a11";
const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

let wasOS: typeof Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});
beforeEach(async () => {
  wasOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  shots.made = [];
  shots.fails = false;
  jest.mocked(Sharing.shareAsync).mockClear();
  await keepLibrary();
  // Whose body the figure is, as the phone keeps it from the last answer: none, unless a test's server answers.
  const figure = new File(Paths.document, `figure-${RAVI.id}.txt`);
  if (figure.exists) figure.delete();
});

/** A Library entry as the phone keeps it; only its id, name and muscles matter here. */
const entry = (id: string, name: string, muscles: { main: string[]; also?: string[]; steady?: string[] }) => ({
  id, status: "published", kind: "strength", level: "beginner", muscles, equipment: [], set: { measuredIn: "reps", start: { sets: 3, reps: 10 } }, met: 5,
  text: { en: { name, about: `${name}.`, steps: ["Do it."], mistakes: [], cautions: [] } },
});
/** The Library kept on the phone: bench press and the curl, the plank; the old move is not in it. */
async function keepLibrary() {
  await libraryFile(RAVI.id).write(JSON.stringify({
    fingerprint: "a".repeat(64), version: 1,
    list: {
      exercises: [
        entry("bench_press", "Bench Press", { main: ["upper_chest", "lower_chest"], also: ["front_delts", "triceps_lateral"] }),
        entry("barbell_curl", "Barbell Curl", { main: ["biceps"], also: ["brachialis"] }),
        entry("plank", "Plank", { main: ["abs"], steady: ["glutes"] }),
      ],
      camera: [],
    },
  }));
}

const ANSWERS: OnboardingAnswers = {
  displayName: "Ravi", weightGoal: null, fitnessGoals: [], age: null, under18: false, gender: null, heightCm: null, weightKg: null, targetWeightKg: null,
  pace: null, dayActivity: null, fitnessLevel: null, pushUpsMax: null, plankHoldSeconds: null, trainingDays: null, sessionMinutes: null,
  availableEquipment: [], trainingPlaces: [], diet: null, mealsPerDay: null, onboardingCompleted: true, updatedAt: null,
};

type Counted = "camera" | "hand";
/** Push day, as the server sends it: bench press 4 × 8 at 60 kg (the last a new heaviest), the curl 10 × 30 kg and
 *  8 × 32.5 kg, a plank of 1:00, and an exercise the Library no longer holds; counted by hand unless said. */
function pushDay(counted: Counted = "hand", more: Record<string, unknown> = {}) {
  const at = new Date(Date.now() - 3_600_000);
  let position = 0;
  const set = (exercise: string, exerciseName: string | null, measuredIn: "reps" | "time", done: number, weightGrams: number | null) => ({
    position: position++, exercise, exerciseName, measuredIn, target: done, done, weightGrams, restSeconds: 60, durationMs: 40_000, counted,
    formScore: counted === "camera" ? 92 : null, formCheck: counted === "camera" ? { repsJudged: done, mistakes: {} } : null,
  });
  return {
    workoutId: PUSH, name: "Push day", startedAt: at.toISOString(), endedAt: null, timeZone: "Asia/Kolkata", startedFrom: "none", effort: null, heartAvg: null,
    heartMax: null, durationMs: (42 * 60 + 10) * 1000, kcalPoint: 356, kcalCalcVersion: 4, kcalWeightKg: 82, platform: "android", formScore: counted === "camera" ? 92 : null,
    sets: [
      ...[0, 1, 2, 3].map(() => set("bench_press", "Bench Press", "reps", 8, 60_000)),
      set("barbell_curl", "Barbell Curl", "reps", 10, 30_000), set("barbell_curl", "Barbell Curl", "reps", 8, 32_500),
      set("plank", "Plank", "time", 60, null), set("old_move", null, "reps", 12, null),
    ],
    newRecords: [{ exercise: "bench_press", measuredIn: "reps", kind: "heaviest", position: 3 }, { exercise: "barbell_curl", measuredIn: "reps", kind: "heaviest", position: 5 }],
    ...more,
  };
}

const place = (id: string, name: string, isMember: boolean) => ({
  id, name, slug: name.toLowerCase().replace(/ /g, "-"), city: null, orgType: "gym", clockFormat: "12h", timezone: "Asia/Kolkata", locale: "en",
  currencyDisplay: "INR", status: "active", staffRole: null, isMember, joinedAt: isMember ? "2026-10-01T00:00:00.000Z" : null,
});

/** The server: Today's reads, the one workout, the person's places and their setup's answers; every request kept. */
function workoutServer(workout: unknown, opts: { orgs?: unknown[]; gender?: OnboardingAnswers["gender"] | null } = {}) {
  const ok = (body: unknown) => (): Reply => ({ status: 200, body });
  const server = fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/workouts": ok({
      items: [{ id: PUSH, name: "Push day", startedAt: (workout as { startedAt: string }).startedAt, platform: "android", setsCount: 8, totalReps: 0, avgFormScore: null, durationMs: 2_530_000, kcalPoint: 356, kcalCalcVersion: 4, qualityFlags: [] }],
      nextCursor: null, limitedToDays: 90, hasAnyWorkouts: true,
    }),
    "/v1/training/app-workouts": ok({ items: [] }),
    "/v1/geo/runs": ok({ items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } }),
    "/v1/nutrition/meals": ok({ items: [], nextCursor: null }),
    [`/v1/training/workouts/${PUSH}`]: ok(workout),
    "/v1/orgs/mine": ok({ orgs: opts.orgs ?? [place(IRON, "Iron House Fitness", true)], formerOrgs: [] }),
    "/v1/users/me/onboarding": opts.gender === null ? () => ({ status: 503, body: { error: "unavailable" } }) : ok({ answers: { ...ANSWERS, gender: opts.gender ?? "female" }, plan: null, missing: ["goal"] }),
  });
  return server;
}

/** From Today's Recent Activity to the workout's page, then Share: the Share page, its reel given a phone's room. */
async function openShare(ask: Ask) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={ask} />);
  const recent = within(await screen.findByTestId("recent-activity", {}, { timeout: 4000 }));
  await fireEvent.press(await recent.findByRole("button", { name: /^Push day/ }));
  expect(await screen.findByLabelText("Time, 42:10", {}, { timeout: 4000 })).toBeTruthy();
  await fireEvent.press(await screen.findByRole("button", { name: "Share Push day" }));
  expect(await screen.findByText("Share your workout")).toBeTruthy();
  await act(async () => {
    await fireEvent(screen.getByTestId("share-reel-box"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 560 } } });
    await Promise.resolve();
  });
  expect(await screen.findByTestId("share-card-list")).toBeTruthy();
}

async function swipeTo(i: number) {
  const step = 400 * 0.72 + 12;
  await act(async () => {
    await fireEvent.scroll(screen.getByTestId("share-reel"), { nativeEvent: { contentOffset: { x: i * step, y: 0 }, contentSize: { width: 1200, height: 560 }, layoutMeasurement: { width: 400, height: 560 } } });
    await Promise.resolve();
  });
}

const KINDS = ["photo", "sticker", "list"] as const;
const card = (kind: (typeof KINDS)[number]) => within(screen.getByTestId(`share-card-${kind}`));

describe("the worst thing: no form score the camera never gave", () => {
  it("a workout counted by hand has no form score on any of its three cards, nor on the picture that leaves the phone", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    for (const kind of KINDS) {
      expect(card(kind).queryByText("Form score")).toBeNull();
      expect(card(kind).queryByText(/· [A-D]\+?$/)).toBeNull();
    }
    await swipeTo(2);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    const made = within(await screen.findByTestId("share-picture"));
    expect(made.queryByText("Form score")).toBeNull();
    expect(made.getByText("Kcal")).toBeTruthy();
  });

  it("one the camera counted carries the score its page's Form box shows, with its grade, on every card", async () => {
    await openShare(workoutServer(pushDay("camera")).ask);
    for (const kind of KINDS) {
      expect(card(kind).getByText("92 · A+")).toBeTruthy();
      expect(card(kind).getByText("Form score")).toBeTruthy();
    }
  });
});

describe("the cards: the workout's page's own numbers", () => {
  it("Your photo, Sticker and Whole workout; the time first, then what the page says; the record in gold; the business", async () => {
    const s = workoutServer(pushDay("hand"));
    await openShare(s.ask);
    expect(screen.getByText("Your photo")).toBeTruthy();
    for (const kind of ["photo", "sticker"] as const) {
      const c = card(kind);
      expect(c.getByText("42:10")).toBeTruthy();
      expect(c.getByText("Time")).toBeTruthy();
      // 4 exercises, 8 sets, 4 × 8 × 60 + 10 × 30 + 8 × 32.5 = 2,480 kg, 356 kcal, as the page lists them.
      for (const [value, word] of [["4", "Exercises"], ["8", "Sets"], ["2,480", "kg lifted"], ["356", "Kcal"]]) {
        expect(c.getByText(value ?? "")).toBeTruthy();
        expect(c.getByText(word ?? "")).toBeTruthy();
      }
      expect(c.getByText(/New records: Bench Press 60 kg and 1 more$/)).toBeTruthy();
      expect(c.getByText("Iron House Fitness")).toBeTruthy();
      expect(c.getByText(/^Push day/)).toBeTruthy();
    }
    await swipeTo(1);
    expect(screen.getByText("Sticker")).toBeTruthy();
    await swipeTo(2);
    expect(screen.getByText("Whole workout")).toBeTruthy();
    // Nothing about the card went to the server: what it read, it read.
    expect(s.asked.filter((one) => one.method !== "GET" && !one.path.startsWith("/v1/auth/"))).toEqual([]);
  });

  it("the muscles are lit on the person's own figure, front and back; no figure before it is known", async () => {
    await openShare(workoutServer(pushDay("hand"), { gender: "female" }).ask);
    expect(await card("photo").findByTestId("share-figure-female-front")).toBeTruthy();
    expect(card("photo").getByTestId("share-figure-female-back")).toBeTruthy();
    expect(card("photo").queryByTestId("share-figure-male-front")).toBeNull();
    // The muscles bench press and the curl work, front and back; the photo and the sticker carry it, the list does not.
    expect(card("sticker").getByTestId("share-figure-female-front")).toBeTruthy();
    expect(card("list").queryByTestId("share-figure-female-front")).toBeNull();
  });

  it("whose body it is not known (no answer, none kept on the phone): no figure, rather than a wrong one", async () => {
    await openShare(workoutServer(pushDay("hand"), { gender: null }).ask);
    expect(card("photo").getByText("42:10")).toBeTruthy();
    expect(screen.queryAllByTestId(/^share-figure/)).toHaveLength(0);
  });

  it("the whole workout lists every exercise as the page names it, a star beside each record, and how many records fell", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    const rows = within(screen.getByTestId("share-card-list-rows"));
    expect(rows.getByText("4 × 8 · 60 kg")).toBeTruthy();
    expect(rows.getByText("2 sets · up to 32.5 kg")).toBeTruthy();
    expect(rows.getByText("1 × 1:00")).toBeTruthy();
    expect(rows.getByText("1 × 12")).toBeTruthy();
    // The exercise the Library no longer holds, by its id word made readable, as the page names it.
    expect(rows.getByText("Old move")).toBeTruthy();
    expect(rows.getByText("Bench Press ★")).toBeTruthy();
    expect(rows.getByText("Barbell Curl ★")).toBeTruthy();
    expect(rows.getByText("Plank")).toBeTruthy();
    expect(card("list").getByText(/^★ 2 new records$/)).toBeTruthy();
    expect(card("list").getByText("42:10")).toBeTruthy();
  });

  it("a member of no business has no business line on any card", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(IRON, "Iron House Fitness", false)] }).ask);
    for (const kind of KINDS) expect(card(kind).queryByText("Iron House Fitness")).toBeNull();
  });
});

describe("Edit card", () => {
  it("a switch for every number but the time, and for the record; one turned off leaves every card", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("On the card")).toBeTruthy();
    for (const name of ["Exercises", "Sets", "Weight lifted", "Calories", "New records: Bench Press 60 kg and 1 more"]) expect(screen.getByLabelText(name)).toBeTruthy();
    expect(screen.queryByLabelText("Time")).toBeNull();
    await fireEvent(screen.getByLabelText("Calories"), "valueChange", false);
    await fireEvent(screen.getByLabelText("New records: Bench Press 60 kg and 1 more"), "valueChange", false);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    for (const kind of KINDS) {
      expect(card(kind).queryByText("356")).toBeNull();
      expect(card(kind).getByText("42:10")).toBeTruthy();
    }
    expect(card("photo").queryByText(/New records/)).toBeNull();
    expect(card("list").queryByText(/new records/)).toBeNull();
    expect(within(screen.getByTestId("share-card-list-rows")).getByText("Bench Press")).toBeTruthy();
  });
});

describe("Share: the whole workout made on the phone", () => {
  it("a 1080 by 1920 JPEG once its picture has drawn, handed to the phone's own list under the workout's name", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    await swipeTo(2);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    const made = await screen.findByTestId("share-picture");
    expect(within(made).getByText("Bench Press ★")).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    await act(async () => {
      await fireEvent(screen.getByTestId("share-picture-art"), "load");
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    expect(shots.made.map((m) => m.options)).toEqual([expect.objectContaining({ format: "jpg", width: 1080, height: 1920 })]);
    const [uri, options] = jest.mocked(Sharing.shareAsync).mock.calls[0] ?? [];
    expect(uri).toMatch(/KWAZO Push day\.jpg$/);
    expect(options).toEqual({ mimeType: "image/jpeg", dialogTitle: "Share your workout" });
  });

  it("opened from the workout's page, the card is the workout as that page read it: it is not read again", async () => {
    const s = workoutServer(pushDay("hand"));
    await openShare(s.ask);
    expect(s.asked.filter((one) => one.path === `/v1/training/workouts/${PUSH}`)).toHaveLength(1);
  });
});

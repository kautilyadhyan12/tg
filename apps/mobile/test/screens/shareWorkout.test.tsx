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
// button, and the Share page's two cards (Your photo and Sticker; Kd, 2026-12-07: no card of every exercise). The worst
// thing it could do to a real person: say something false about their workout, above all a form score on a workout they
// counted by hand (Kd, 2026-12-06). Then: every number is the page's own, the muscles are the person's own figure's, and
// the card is made into a picture on the phone and handed to the phone's own share list.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const { shots } = jest.requireMock<{ shots: { made: { view: unknown; options: { format: string; width: number; height: number } }[]; fails: boolean } }>("react-native-view-shot");
const { instagram } = jest.requireMock<{ instagram: { opened: { sticker: string; backdrop: string | null }[]; reset: () => void } }>("../../src/screens/share/instagramNative");
const PUSH = "8d1b5b8e-1c3e-4f53-9d0e-8a9c2b1f0a11";
const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const LOTUS = "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b";
const PULSE = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";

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
  instagram.reset();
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
  pace: null, dayActivity: null, fitnessLevel: "beginner", pushUpsMax: null, plankHoldSeconds: null, trainingDays: null, sessionMinutes: null,
  availableEquipment: ["dumbbells"], trainingPlaces: ["gym"], diet: null, mealsPerDay: null, onboardingCompleted: true, updatedAt: null,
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

const place = (id: string, name: string, isMember: boolean, staffRole: "owner" | "trainer" | null = null) => ({
  id, name, slug: name.toLowerCase().replace(/ /g, "-"), city: null, orgType: "gym", clockFormat: "12h", timezone: "Asia/Kolkata", locale: "en",
  currencyDisplay: "INR", status: "active", staffRole, isMember, joinedAt: isMember ? "2026-10-01T00:00:00.000Z" : null,
});

/** The server: Today's reads, the one workout, the person's places and their setup's answers; every request kept. */
function workoutServer(workout: unknown, opts: { orgs?: unknown[]; gender?: OnboardingAnswers["gender"] | null; setup?: () => Promise<Reply> } = {}) {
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
    "/v1/users/me/onboarding":
      opts.setup ?? (opts.gender === null ? () => ({ status: 503, body: { error: "unavailable" } }) : ok({ answers: { ...ANSWERS, gender: opts.gender ?? "female" }, plan: null, missing: ["goal"] })),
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
  expect(await screen.findByTestId("share-card-sticker")).toBeTruthy();
}

async function swipeTo(i: number) {
  const step = 400 * 0.72 + 12;
  await act(async () => {
    await fireEvent.scroll(screen.getByTestId("share-reel"), { nativeEvent: { contentOffset: { x: i * step, y: 0 }, contentSize: { width: 1200, height: 560 }, layoutMeasurement: { width: 400, height: 560 } } });
    await Promise.resolve();
  });
}

const KINDS = ["photo", "sticker"] as const;
const card = (kind: (typeof KINDS)[number]) => within(screen.getByTestId(`share-card-${kind}`));

describe("the worst thing: no form score the camera never gave", () => {
  it("a workout counted by hand has no form score on either card, nor on the picture that leaves the phone", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    for (const kind of KINDS) {
      expect(card(kind).queryByText("Form score")).toBeNull();
      expect(card(kind).queryByText(/· [A-D]\+?$/)).toBeNull();
    }
    await swipeTo(1);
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
  it("Your photo and Sticker, no third card; the time first, then what the page says; the record in gold; the business", async () => {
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
    // Two cards: no card of every exercise (Kd, 2026-12-07).
    expect(screen.queryByTestId("share-card-list")).toBeNull();
    expect(screen.queryByText("Whole workout")).toBeNull();
    // Nothing about the card went to the server: what it read, it read.
    expect(s.asked.filter((one) => one.method !== "GET" && !one.path.startsWith("/v1/auth/"))).toEqual([]);
  });

  it("the muscles the workout worked are lit on the person's own figure, front and back, as the Library says each works them", async () => {
    await openShare(workoutServer(pushDay("hand"), { gender: "female" }).ask);
    expect(await card("photo").findByTestId("share-figure-female-front")).toBeTruthy();
    expect(card("photo").getByTestId("share-figure-female-back")).toBeTruthy();
    expect(card("photo").queryByTestId("share-figure-male-front")).toBeNull();
    const front = within(card("photo").getByTestId("share-figure-female-front"));
    // Bench press works the chest hard and the front of the shoulders too; the curl the biceps; the plank the abs.
    expect(front.getAllByTestId("muscle-upper_chest-main").length).toBeGreaterThan(0);
    expect(front.getAllByTestId("muscle-front_delts-also").length).toBeGreaterThan(0);
    expect(front.getAllByTestId("muscle-biceps-main").length).toBeGreaterThan(0);
    expect(front.getAllByTestId("muscle-abs-main").length).toBeGreaterThan(0);
    // The glutes only keep the body steady in the plank: not lit. No exercise here works the legs.
    expect(screen.queryAllByTestId(/^muscle-glutes-/)).toHaveLength(0);
    expect(screen.queryAllByTestId(/^muscle-rectus_femoris-/)).toHaveLength(0);
    // The Sticker carries the same figure.
    expect(within(card("sticker").getByTestId("share-figure-female-front")).getAllByTestId("muscle-upper_chest-main").length).toBeGreaterThan(0);
  });

  it("whose body it is not yet heard, and none kept on the phone: no card to share until it is, then the card with its figure (round one, L2)", async () => {
    let answer: (reply: Reply) => void = () => undefined;
    const held = new Promise<Reply>((resolve) => {
      answer = resolve;
    });
    const s = workoutServer(pushDay("hand"), { setup: () => held });
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
    await fireEvent.press(await within(await screen.findByTestId("recent-activity", {}, { timeout: 4000 })).findByRole("button", { name: /^Push day/ }));
    expect(await screen.findByLabelText("Time, 42:10", {}, { timeout: 4000 })).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Share Push day" }));
    await act(async () => {
      await fireEvent(screen.getByTestId("share-reel-box"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 560 } } });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByText("Loading your card…")).toBeTruthy();
    expect(screen.queryByTestId("share-card-sticker")).toBeNull();
    expect(screen.getByRole("button", { name: "Add a photo" })).toBeDisabled();
    await act(async () => {
      answer({ status: 200, body: { answers: { ...ANSWERS, gender: "male" }, plan: null, missing: ["goal"] } });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(await card("sticker").findByTestId("share-figure-male-front")).toBeTruthy();
  });

  it("a card saved with the figure kept on the phone, then the server says the other: that card was never saved, and nothing says it was (39e's re-check, N4)", async () => {
    const figure = new File(Paths.document, `figure-${RAVI.id}.txt`);
    figure.create();
    figure.write("male");
    let answer: (reply: Reply) => void = () => undefined;
    const held = new Promise<Reply>((resolve) => {
      answer = resolve;
    });
    await openShare(workoutServer(pushDay("hand"), { setup: () => held }).ask);
    expect(await card("sticker").findByTestId("share-figure-male-front")).toBeTruthy();
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    await act(async () => {
      await fireEvent(await screen.findByTestId("share-picture"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    await act(async () => {
      answer({ status: 200, body: { answers: { ...ANSWERS, gender: "female" }, plan: null, missing: ["goal"] } });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(await card("sticker").findByTestId("share-figure-female-front")).toBeTruthy();
    expect(screen.queryByText("Saved to your photos.")).toBeNull();
  });

  it("the card is spoken with its time's word first: Time 42:10 (round one, L3)", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    expect(screen.getByLabelText("Your photo card: Time 42:10, Push day, Iron House Fitness")).toBeTruthy();
  });

  it("whose body it is not known (no answer, none kept on the phone): no figure, rather than a wrong one", async () => {
    await openShare(workoutServer(pushDay("hand"), { gender: null }).ask);
    expect(card("photo").getByText("42:10")).toBeTruthy();
    expect(screen.queryAllByTestId(/^share-figure/)).toHaveLength(0);
  });

  it("a member of no business has no business line on any card", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(IRON, "Iron House Fitness", false)] }).ask);
    for (const kind of KINDS) expect(card(kind).queryByText("Iron House Fitness")).toBeNull();
  });
});

// Moved from the run's tests at 39c's click-through: since then only a workout's card carries the business's name (Kd: "the
// business name in meal and runing is not needed").
describe("the business's name: on a workout's card, for its own members only (39a's worst thing)", () => {
  it("a member of Iron House who owns Pulse Studio: Iron House in its pill on every card and the picture, Pulse Studio on none, and no switch for it", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(PULSE, "Pulse Studio", false, "owner"), place(IRON, "Iron House Fitness", true)] }).ask);
    for (const kind of KINDS) {
      expect(within(card(kind).getByTestId("share-business")).getByText("Iron House Fitness")).toBeTruthy();
      expect(card(kind).queryByText("Pulse Studio")).toBeNull();
    }
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    const made = within(await screen.findByTestId("share-picture"));
    expect(within(made.getByTestId("share-business")).getByText("Iron House Fitness")).toBeTruthy();
    expect(made.queryByText("Pulse Studio")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("On the card")).toBeTruthy();
    expect(screen.queryByLabelText("Iron House Fitness")).toBeNull();
    expect(screen.queryByLabelText("Business name")).toBeNull();
    expect(screen.queryByLabelText("Business")).toBeNull();
  });

  it("an Instagram story's sticker carries the member's business, as the card does, and Instagram is handed that sticker (39d)", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(PULSE, "Pulse Studio", false, "owner"), place(IRON, "Iron House Fitness", true)] }).ask);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Add to Instagram story" }));
    const made = await screen.findByTestId("share-picture");
    expect(within(within(made).getByTestId("share-business")).getByText("Iron House Fitness")).toBeTruthy();
    expect(within(made).queryByText("Pulse Studio")).toBeNull();
    expect(within(made).getByText("2,480")).toBeTruthy();
    await act(async () => {
      await fireEvent(made, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    expect(instagram.opened[0]?.sticker).toMatch(/KWAZO Push day sticker\.png$/);
    expect(instagram.opened[0]?.backdrop).toBeNull();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("from Your photo, the member's business is on the story's sticker once, and never on the photo behind it (round one, T3)", async () => {
    const { picker } = jest.requireMock<{ picker: { next: unknown } }>("expo-image-picker");
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(PULSE, "Pulse Studio", false, "owner"), place(IRON, "Iron House Fitness", true)] }).ask);
    await fireEvent.press(screen.getByRole("button", { name: "Add a photo" }));
    picker.next = { canceled: false, assets: [{ uri: "file:///photos/gym.jpg", width: 3000, height: 4000 }] };
    await fireEvent.press(await screen.findByRole("button", { name: "Choose from your photos" }));
    await act(async () => {
      await fireEvent(await screen.findByTestId("share-card-photo-art"), "load");
      await fireEvent(screen.getByTestId("share-card-photo-blur"), "load");
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Instagram story" }));
    // The sticker: the words and the business's name, no photo.
    const words = await screen.findByTestId("share-picture");
    expect(screen.queryByTestId("share-picture-art")).toBeNull();
    expect(within(within(words).getByTestId("share-business")).getByText("Iron House Fitness")).toBeTruthy();
    expect(within(words).queryByText("Pulse Studio")).toBeNull();
    await act(async () => {
      await fireEvent(words, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    // The photo behind it: no business, no words, so the name is on the story once.
    expect(await screen.findByTestId("share-picture-art")).toBeTruthy();
    expect(within(screen.getByTestId("share-picture")).queryByTestId("share-business")).toBeNull();
    expect(within(screen.getByTestId("share-picture")).queryByText("Iron House Fitness")).toBeNull();
    expect(within(screen.getByTestId("share-picture")).queryByText("2,480")).toBeNull();
    await act(async () => {
      await fireEvent(screen.getByTestId("share-picture-art"), "load");
      await fireEvent(screen.getByTestId("share-picture-blur"), "load");
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    expect(instagram.opened[0]?.sticker).toMatch(/KWAZO Push day sticker\.png$/);
    expect(instagram.opened[0]?.backdrop).toMatch(/KWAZO Push day photo\.jpg$/);
  });

  it("somebody who only works at a business, and is a member of none, has no business on an Instagram story's sticker (39d)", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(PULSE, "Pulse Studio", false, "owner")] }).ask);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Add to Instagram story" }));
    const made = await screen.findByTestId("share-picture");
    expect(within(made).queryByTestId("share-business")).toBeNull();
    expect(within(made).queryByText("Pulse Studio")).toBeNull();
  });

  it("somebody who only works at a business, and is a member of none, has no business on their card", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(PULSE, "Pulse Studio", false, "owner"), place(LOTUS, "Lotus Yoga", false, "trainer")] }).ask);
    for (const kind of KINDS) {
      expect(card(kind).queryByTestId("share-business")).toBeNull();
      expect(card(kind).queryByText("Pulse Studio")).toBeNull();
      expect(card(kind).queryByText("Lotus Yoga")).toBeNull();
    }
  });

  it("a member of two picks which name shows; the card changes at once", async () => {
    await openShare(workoutServer(pushDay("hand"), { orgs: [place(IRON, "Iron House Fitness", true), place(LOTUS, "Lotus Yoga", true)] }).ask);
    expect(card("sticker").getByText("Iron House Fitness")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("Business name")).toBeTruthy();
    await fireEvent.press(screen.getByText("Lotus Yoga"));
    expect(card("sticker").getByText("Lotus Yoga")).toBeTruthy();
    expect(card("sticker").queryByText("Iron House Fitness")).toBeNull();
  });

  it("while the person's businesses cannot be read, no card is shown or sent, and Try again reads them", async () => {
    let down = true;
    const s = workoutServer(pushDay("hand"));
    const ask: Ask = async (url, init) => {
      if (new URL(url).pathname === "/v1/orgs/mine" && down) throw new Error("no signal");
      return s.ask(url, init);
    };
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={ask} />);
    await fireEvent.press(await within(await screen.findByTestId("recent-activity", {}, { timeout: 4000 })).findByRole("button", { name: /^Push day/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Share Push day" }));
    await act(async () => {
      await fireEvent(screen.getByTestId("share-reel-box"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 560 } } });
      await Promise.resolve();
    });
    expect(await screen.findByText("Your card couldn't load.")).toBeTruthy();
    expect(screen.queryByTestId("share-card-sticker")).toBeNull();
    expect(screen.getByRole("button", { name: "Add a photo" })).toBeDisabled();
    down = false;
    // The Share page's own, over the Dashboard's, which reads the same businesses.
    const again = screen.getAllByRole("button", { name: "Try again" }).at(-1);
    if (again === undefined) throw new Error("the Share page has no Try again");
    await fireEvent.press(again);
    expect(await card("sticker").findByText("Iron House Fitness")).toBeTruthy();
  });
});

describe("Edit card", () => {
  it("a title emptied leaves no title: the day alone, on every card and the picture (Kd, 39c's click-through: \"leg day was still there\")", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByDisplayValue("Push day")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Title"), "");
    // The empty box asks for one; it never shows the old name as if it were still there.
    expect(screen.getByPlaceholderText("Add a title")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Push day")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    for (const kind of KINDS) {
      expect(card(kind).queryByText(/Push day/)).toBeNull();
      expect(card(kind).getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}$/)).toBeTruthy();
    }
    expect(screen.getByLabelText("Your photo card: Time 42:10, Iron House Fitness")).toBeTruthy();
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    const made = await screen.findByTestId("share-picture");
    expect(within(made).queryByText(/Push day/)).toBeNull();
    await act(async () => {
      await fireEvent(made, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    expect(jest.mocked(Sharing.shareAsync).mock.calls[0]?.[0]).toMatch(/KWAZO workout sticker\.png$/);
  });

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
    expect(card("sticker").queryByText(/New records/)).toBeNull();
  });
});

describe("Share: made on the phone", () => {
  it("the sticker: a 1080 by 1920 see-through PNG once drawn, handed to the phone's own list under the workout's name", async () => {
    await openShare(workoutServer(pushDay("hand")).ask);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    const made = await screen.findByTestId("share-picture");
    expect(within(made).getByText("2,480")).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    await act(async () => {
      await fireEvent(made, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    expect(shots.made.map((m) => m.options)).toEqual([expect.objectContaining({ format: "png", width: 1080, height: 1920 })]);
    const [uri, options] = jest.mocked(Sharing.shareAsync).mock.calls[0] ?? [];
    expect(uri).toMatch(/KWAZO Push day sticker\.png$/);
    expect(options).toEqual({ mimeType: "image/png", dialogTitle: "Share your workout" });
  });

  it("opened from the workout's page, the card is the workout as that page read it: it is not read again", async () => {
    const s = workoutServer(pushDay("hand"));
    await openShare(s.ask);
    expect(s.asked.filter((one) => one.path === `/v1/training/workouts/${PUSH}`)).toHaveLength(1);
  });
});

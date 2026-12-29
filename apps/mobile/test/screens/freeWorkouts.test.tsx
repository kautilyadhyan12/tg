// The free plan's saved workouts and camera, as the phone shows them (ROADMAP Stage 5 21e-iv-b; Kd,
// rulings/2026-12-14-21e-iv-b.md: 2 saved workouts of 5 exercises; the camera on 20 exercises, 63h, rulings/2026-12-29-63h.md). The
// server decides both; the phone says where the person meets one, with See KWAZO Pro, and never stops anybody doing a
// workout. The exercises are the real Library files, sent as the server publishes them.
//
// THE WORST THING: Ravi pays for KWAZO Pro, or the server cannot be asked, and his Smith Machine Squat loses the camera, or his
// workout of 6 exercises is said not to save. The first tests.
import { readdirSync, readFileSync } from "node:fs";
import type { OnboardingAnswers } from "@app/shared";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { File, Paths } from "expo-file-system";
import { App } from "../../src/App";
import { keepTiming } from "../../src/library/keeper";
import { forgetStores } from "../../src/library/myWorkout";
import { LIBRARY_PATH } from "../../src/library/store";
import { SEE_PRO } from "../../src/screens/pro/ProTeaser";
import { proRefused } from "../../src/screens/pro/ProState";
import type { Ask } from "../../src/session/calls";
import { fakeServer, kept, memoryStore, RAVI, tokens, type Reply, type Route } from "../kit";

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const FOLDER = `${__dirname}/../../../../packages/shared/library/exercises/`;
const FILES = readdirSync(FOLDER).filter((name) => name.endsWith(".json"));
const IDS = FILES.map((name) => name.replace(/\.json$/, ""));
const DOWNLOAD = {
  fingerprint: "c".repeat(64),
  version: 1,
  list: { exercises: FILES.map((name) => ({ ...(JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as object), status: "live", met: 3 })), camera: [] },
};

const ANSWERS: OnboardingAnswers = {
  displayName: "Ravi", weightGoal: null, fitnessGoals: [], age: null, under18: false, gender: null, heightCm: null, weightKg: null, targetWeightKg: null,
  pace: null, dayActivity: null, fitnessLevel: "beginner", pushUpsMax: null, plankHoldSeconds: null, trainingDays: null, sessionMinutes: null,
  availableEquipment: ["dumbbells"], trainingPlaces: ["gym"], diet: null, mealsPerDay: null, onboardingCompleted: true, updatedAt: null,
};
const noRecords = (exercise: string) => ({ exercise, reps: { heaviest: null, mostReps: null, bestEstimated1rm: null, mostLifted: null }, time: { longestHold: null, heaviest: null }, recent: [], days: {}, limitedToDays: null });

/** The person's plan, as GET /v1/entitlements/me and the saved routes answer it: `pro` KWAZO Pro, `free` the free plan,
 *  `unknown` a server that cannot be asked about the plan (the saved routes keep KWAZO Pro's limits). `saved`: how many saved
 *  workouts the account holds. The saved routes keep and refuse as the api does (61c, 21e-iv-b). */
type Plan = "pro" | "free" | "unknown";
interface Held {
  name: string;
  editedAt: string;
  exercises: { exercise: string; measuredIn: string; sets: unknown[] }[];
}
function server(start: Plan, saved = 0) {
  // The plan may change while the app is open: a purchase (`set`).
  const state = { plan: start, listOnline: true };
  const limitsNow = () => (state.plan === "free" ? { most: 2, exercisesMost: 5 } : { most: 50, exercisesMost: 50 });
  const account = new Map<string, Held>(
    Array.from({ length: saved }, (_, i): [string, Held] => [
      `0000000${String(i)}-0000-4000-8000-000000000000`,
      { name: `Saved ${String(i + 1)}`, editedAt: "2026-12-01T10:00:00.000Z", exercises: [{ exercise: "squat", measuredIn: "reps", sets: [{ target: 10, weightGrams: null, restSeconds: null }] }] },
    ]),
  );
  const records = Object.fromEntries(IDS.map((id): [string, Route] => [`/v1/training/exercises/${id}/records`, () => ({ status: 200, body: noRecords(id) })]));
  const routes: Record<string, Route> = {
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me/onboarding": () => ({ status: 200, body: { answers: ANSWERS, plan: null, missing: ["goal"] } }),
    ...records,
    "/v1/entitlements/me": (): Reply => {
      if (state.plan === "unknown") throw new Error("Network request failed");
      const pro = state.plan === "pro";
      return { status: 200, body: { entitlements: { pro_features: pro, history_days: pro ? -1 : 7 }, source: pro ? "own_subscription" : "free", history_from: null } };
    },
  };
  const fake = fakeServer(routes);
  const puts: string[] = [];
  const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: () => Promise.resolve(body) });
  const ask: Ask = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === LIBRARY_PATH) return answer(200, DOWNLOAD);
    if (!path.startsWith("/v1/training/saved")) return fake.ask(url, init);
    if (!state.listOnline) throw new Error("Network request failed");
    const limits = limitsNow();
    const id = path.split("/")[4];
    if (id === undefined) {
      const list = [...account.entries()].map(([key, w]) => ({ id: key, name: w.name, editedAt: w.editedAt, exercises: [...new Set(w.exercises.map((e) => e.exercise))], setsCount: w.exercises.length }));
      return answer(200, { savedWorkouts: list, ...limits });
    }
    if (init.method === "PUT") {
      puts.push(id);
      const body = JSON.parse(init.body ?? "{}") as Held;
      const had = account.get(id);
      if (had === undefined && account.size >= limits.most) return answer(409, { error: "saved_workouts_full", message: "x", most: limits.most, requestId: "r" });
      if (body.exercises.length > Math.max(limits.exercisesMost, had?.exercises.length ?? 0)) return answer(403, { error: "saved_workout_too_long", message: "x", most: limits.exercisesMost, requestId: "r" });
      account.set(id, body);
      return answer(had === undefined ? 201 : 200, { id, status: had === undefined ? "created" : "updated", editedAt: body.editedAt });
    }
    const held = account.get(id);
    return held === undefined ? answer(404, { error: "not_found", message: "x" }) : answer(200, { id, ...held });
  };
  return { ask, account, puts, state };
}

/** The phone's copy of the person's saved list, as a phone that opened My Workout before keeps it. */
function keptList(most: number, exercisesMost: number) {
  const file = new File(Paths.document, `saved-workouts-${RAVI.id}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify({ v: 1, most, exercisesMost, entries: [] }));
}

/** My Workout as the phone keeps it: a name and these exercises, each on the Library's own numbers. */
function myWorkout(name: string, ids: readonly string[]) {
  const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify({ v: 2, name, items: ids.map((id) => ({ id, plan: null })), from: null, base: null }));
}

const settle = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

async function openWorkout(ask: Ask) {
  await render(<App extra={extra} store={memoryStore(kept(1))} ask={ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  // The plan is read as the tabs open: its answer drawn before anything is pressed.
  await settle(50);
}
const openExercise = async (name: RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const openMine = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
};

/** Six of the Library's exercises, the camera's own and not. */
const SIX = ["squat", "sumo_squat", "calf_raise", "barbell_curl", "prisoner_squat", "squat_jump"];

beforeEach(() => {
  for (const one of Paths.document.list()) if (one.name.startsWith("library-") || one.name.startsWith("my-workout-") || one.name.startsWith("workout") || one.name.startsWith("saved-") || one.name.startsWith("own-sets-")) one.delete();
  forgetStores();
  keepTiming.pauseMs = 20;
  // A phone with the camera's module: the plan alone decides.
  jest.requireMock<{ poseCamera: { missing: boolean } }>("../../src/camera/poseCameraNative").poseCamera.missing = false;
});

describe("THE WORST THING: a person who pays, or whose plan cannot be read, loses the camera or the save", () => {
  it.each<[string, Plan]>([
    ["on KWAZO Pro", "pro"],
    ["with no answer about the plan", "unknown"],
  ])("%s, Smith Machine Squat, not one of the 20 free, is counted by the camera and says nothing of KWAZO Pro", async (_, plan) => {
    await openWorkout(server(plan).ask);
    await openExercise(/^Smith Machine Squat/);
    expect(await screen.findByText("Auto rep count & form check")).toBeTruthy();
    expect(screen.queryByTestId("camera-pro-line")).toBeNull();
    expect(screen.queryByText("Manual tracking")).toBeNull();
  });

  it.each<[string, Plan]>([
    ["on KWAZO Pro", "pro"],
    ["with no answer about the plan", "unknown"],
  ])("%s, the server's list (50 of 50) decides, and a workout of 6 exercises saves itself, with 2 saved already", async (_, plan) => {
    myWorkout("Legs", SIX);
    const s = server(plan, 2);
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(s.account.size).toBe(3);
    expect([...s.account.values()].find((w) => w.name === "Legs")?.exercises).toHaveLength(6);
    expect(screen.queryByText(/workouts of up to/)).toBeNull();
    expect(screen.queryByRole("button", { name: SEE_PRO })).toBeNull();
  });
});

describe("the free plan", () => {
  it("Squat, one of the 20 free, is counted by the camera; Smith Machine Squat's page says Auto rep count & form check too, and that it comes with KWAZO Pro (Kd, 2026-12-25)", async () => {
    await openWorkout(server("free").ask);
    await openExercise(/^Squat,|^Squat$/);
    expect(await screen.findByText("Auto rep count & form check")).toBeTruthy();
    expect(screen.queryByTestId("camera-pro-line")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await openExercise(/^Smith Machine Squat/);
    expect(await screen.findByText("Auto rep count & form check")).toBeTruthy();
    expect(screen.queryByText("Manual tracking")).toBeNull();
    const line = await screen.findByTestId("camera-pro-line");
    expect(within(line).getByText("Auto rep count & form check come with KWAZO Pro.")).toBeTruthy();
    await fireEvent.press(within(line).getByRole("button", { name: SEE_PRO }));
    expect(await screen.findByTestId("pro-page")).toBeTruthy();
  });

  it("65i-a: an exercise with no mistake the camera checks says form check too, since it gives a form score, and that both come with KWAZO Pro", async () => {
    await openWorkout(server("free").ask);
    await openExercise(/^Dumbbell Preacher Curl/);
    expect(await screen.findByText("Auto rep count & form check")).toBeTruthy();
    // 65g's review, T2: the space after the words is what keeps the last word in sight on a small phone (measured a hair too narrow, it went to
    // a line of its own nobody sees); a search by words ignores it, so the label's own words are read.
    expect(String(screen.getByText("Auto rep count & form check").props.children)).toBe("Auto rep count & form check ");
    expect(within(await screen.findByTestId("camera-pro-line")).getByText("Auto rep count & form check come with KWAZO Pro.")).toBeTruthy();
  });

  it.each<[string, Plan, boolean]>([
    ["on the free plan", "free", true],
    ["on KWAZO Pro", "pro", false],
    ["with no answer about the plan", "unknown", false],
  ])("65f's review, L5: %s, the Library's filter says the camera counts some of them, or says nothing", async (_, plan, said) => {
    await openWorkout(server(plan).ask);
    await fireEvent.press(await screen.findByRole("button", { name: /^Filters/ }));
    expect(await screen.findByText("How it is counted")).toBeTruthy();
    const line = "On the free plan the camera counts some of these. The rest come with KWAZO Pro.";
    if (said) expect(await screen.findByText(line)).toBeTruthy();
    else expect(screen.queryByText(line)).toBeNull();
  });

  it("a workout of 6 exercises is not saved: the line says why and that it can still be started, with See KWAZO Pro", async () => {
    keptList(2, 5);
    myWorkout("Legs", SIX);
    const s = server("free");
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("The free plan saves workouts of up to 5 exercises. This one has 6. You can still start it.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start workout" })).toBeTruthy();
    await settle(100);
    expect(s.puts).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: SEE_PRO }));
    expect(await screen.findByTestId("pro-page")).toBeTruthy();
  });

  it("on a phone that never read the list, the server refuses it, and the line then says why, its name kept", async () => {
    myWorkout("Legs", SIX);
    const s = server("free");
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("The free plan saves workouts of up to 5 exercises. This one has 6. You can still start it.")).toBeTruthy();
    expect(s.account.size).toBe(0);
    expect(screen.queryByText("Saved on this phone.")).toBeNull();
    expect(screen.queryByText("Name this workout to save it")).toBeNull();
    expect(screen.queryByText(/couldn't be saved/)).toBeNull();
  });

  it("taken down to 5, it saves itself", async () => {
    keptList(2, 5);
    myWorkout("Legs", SIX.slice(0, 5));
    const s = server("free");
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect([...s.account.values()].map((w) => w.exercises.length)).toEqual([5]);
    expect(screen.queryByText(/workouts of up to/)).toBeNull();
  });

  it("a new workout with 2 saved, on a phone that never read the list: refused, never said to wait on the phone, and the line says the free plan keeps 2, with See KWAZO Pro", async () => {
    myWorkout("Legs", ["squat"]);
    const s = server("free", 2);
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("You have 2 saved workouts, the most the free plan keeps. Delete one to save this one.")).toBeTruthy();
    expect(screen.getByRole("button", { name: SEE_PRO })).toBeTruthy();
    await settle(100);
    expect(s.account.size).toBe(2);
    expect(screen.queryByText("Saved on this phone.")).toBeNull();
  });

  it("round one H1: Ravi pays while My Workout is open; once the app hears it, the free plan's line goes and his workout of 6 saves itself", async () => {
    keptList(2, 5);
    myWorkout("Legs", SIX);
    const s = server("free");
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("The free plan saves workouts of up to 5 exercises. This one has 6. You can still start it.")).toBeTruthy();
    s.state.plan = "pro";
    // The purchase's check, as the KWAZO Pro page asks it: every ProState reads the plan again.
    await act(async () => {
      proRefused();
      await Promise.resolve();
    });
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.queryByText(/workouts of up to/)).toBeNull();
    expect([...s.account.values()].map((w) => w.exercises.length)).toEqual([6]);
  });

  it("with no signal, the phone keeps to what the server last said: a free person's copy (2 of 5) says a workout of 6 is not saved, and nothing is sent", async () => {
    keptList(2, 5);
    myWorkout("Legs", SIX);
    const s = server("unknown");
    s.state.listOnline = false;
    await openWorkout(s.ask);
    await openMine();
    expect(await screen.findByText("The free plan saves workouts of up to 5 exercises. This one has 6. You can still start it.")).toBeTruthy();
    await settle(100);
    expect(s.puts).toEqual([]);
  });
});

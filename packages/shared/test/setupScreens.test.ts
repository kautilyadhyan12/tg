// The shorter setup's rules (ROADMAP Stage 5 item 14f): which screens setup asks, which wait for
// the page that first needs them, when a screen counts as answered, and what "Your plan" lists.
import { describe, expect, it } from "vitest";
import {
  ASKED_LATER,
  DIETS,
  EQUIPMENT,
  FULL_GYM,
  equipmentSchema,
  fullGym,
  toggleEquipment,
  toggleFullGym,
  NOT_ANSWERED,
  SCREENS,
  SCREEN_OF_MISSING,
  SETUP_PARTS,
  SETUP_SCREENS,
  setupAnswered,
  setupScreenOf,
  targetBox,
  workoutsCount,
  type PlanNumbers,
  allScreens,
  answerRows,
  firstOpenScreen,
  missingPlanInputSchema,
  missingSetupAnswerSchema,
  openSetupAnswers,
  reachableScreens,
  screenAnswered,
  visibleScreens,
  type SetupAnswers,
  type SetupScreenId,
} from "../src/index.js";

const health = (answered: boolean): SetupAnswers["health"] => ({
  answered,
  hasCondition: answered ? false : null,
  checkFirst: null,
  safeMode: false,
  noCalorieCut: false,
  updatedAt: answered ? "2026-12-07T10:00:00.000Z" : null,
});

/** Everything the shorter setup asks, answered, for someone losing weight; nothing it does not ask. */
const SHORT: SetupAnswers = {
  displayName: "Asha",
  weightGoal: "lose",
  fitnessGoals: [],
  age: 32,
  under18: false,
  gender: "female",
  heightCm: 173,
  weightKg: 70.1,
  targetWeightKg: 65,
  pace: "steady",
  dayActivity: "sitting",
  trainingDays: 4,
  sessionMinutes: 45,
  fitnessLevel: null,
  pushUpsMax: null,
  plankHoldSeconds: null,
  availableEquipment: [],
  trainingPlaces: [],
  diet: null,
  mealsPerDay: null,
  onboardingCompleted: false,
  updatedAt: null,
  health: health(true),
};

const ids = (screens: readonly { id: SetupScreenId }[]): SetupScreenId[] => screens.map((s) => s.id);

describe("the shorter setup", () => {
  it("is four screens for everybody (43b): About you with Your goal, Your week with Your target, Health, You're all set", () => {
    for (const weightGoal of ["lose", "gain", "maintain", null] as const) {
      expect(ids(visibleScreens()), String(weightGoal)).toEqual(["about", "week", "health", "gym", "plan"]);
    }
    expect(SETUP_SCREENS.map((s) => s.title)).toEqual(["About you", "Your week", "Health", "Your gym or studio", "You’re all set"]);
    expect(SETUP_PARTS).toEqual({ about: ["about", "goal"], week: ["target", "week"] });
    expect([setupScreenOf("goal"), setupScreenOf("target"), setupScreenOf("health")]).toEqual(["about", "week", "health"]);
    // Every question setup asked before 43b is still asked on one of the four.
    const asked = SETUP_SCREENS.flatMap((s) => SETUP_PARTS[s.id] ?? [s.id]);
    for (const id of ["goal", "about", "target", "week", "health"] as const) expect(asked, id).toContain(id);
  });

  it("Your week is answered for Keep without a target, and for Lose only with one on the right side", () => {
    expect(setupAnswered("week", { ...SHORT, weightGoal: "maintain", targetWeightKg: null, pace: null })).toBe(true);
    expect(setupAnswered("week", { ...SHORT, targetWeightKg: null })).toBe(false);
    expect(setupAnswered("week", { ...SHORT, targetWeightKg: 80 })).toBe(false);
    expect(setupAnswered("about", { ...SHORT, weightGoal: null })).toBe(false);
    expect(setupAnswered("about", SHORT)).toBe(true);
  });

  it("keeps every screen: the three asked later are listed after the ones setup asks, none dropped", () => {
    expect([...ASKED_LATER]).toEqual(["training", "equipment", "food"]);
    expect(ids(allScreens(SHORT))).toEqual(["goal", "about", "target", "week", "health", "training", "equipment", "food", "gym", "plan"]);
    expect(ids(SCREENS)).toEqual(ids(allScreens(SHORT)));
    for (const later of ASKED_LATER) expect(ids(visibleScreens()), later).not.toContain(later);
  });

  it("finishes on the short answers alone: the level, the equipment and the food answers hold nothing back", () => {
    expect(screenAnswered("plan", SHORT)).toBe(true);
    expect(firstOpenScreen(SHORT)).toBe("plan");
    expect(openSetupAnswers([], SHORT)).toEqual([]);
    for (const later of ASKED_LATER) expect(screenAnswered(later, SHORT), later).toBe(false);
  });

  // Every answer setup still asks, each left out in turn: its own screen is open, the plan is not
  // answered, and the person lands on that screen.
  const NEEDED: readonly (readonly [string, Partial<SetupAnswers>, SetupScreenId])[] = [
    ["the weight choice", { weightGoal: null }, "goal"],
    ["the age", { age: null }, "about"],
    ["the gender", { gender: null }, "about"],
    ["the height", { heightCm: null }, "about"],
    ["the weight", { weightKg: null }, "about"],
    ["the target weight", { targetWeightKg: null }, "target"],
    ["the pace", { pace: null }, "target"],
    ["a target on the wrong side of the weight", { targetWeightKg: 80 }, "target"],
    ["the training days", { trainingDays: null }, "week"],
    ["the session length", { sessionMinutes: null }, "week"],
    ["the normal day, now on Your week", { dayActivity: null }, "week"],
    ["the health question", { health: health(false) }, "health"],
    ["no health answer read at all", { health: null }, "health"],
  ];
  it.each(NEEDED)("is not finished without %s", (_what, without, screen) => {
    const answers = { ...SHORT, ...without };
    expect(screenAnswered(screen, answers)).toBe(false);
    expect(screenAnswered("plan", answers)).toBe(false);
    expect(setupAnswered(setupScreenOf(screen), answers)).toBe(false);
    expect(firstOpenScreen(answers)).toBe(setupScreenOf(screen));
    expect([...reachableScreens(answers)]).toContain(setupScreenOf(screen));
    expect([...reachableScreens(answers)]).not.toContain("plan");
  });

  it("sends every answer the server can name as missing to a screen setup asks", () => {
    for (const key of missingSetupAnswerSchema.options) {
      const screen = SCREEN_OF_MISSING[key];
      expect(screen, key).toBeDefined();
      expect(ids(visibleScreens()), key).toContain(screen);
    }
    // The normal day is asked on Your week since 14f; the food answers are no part of a finish.
    expect(SCREEN_OF_MISSING["dayActivity"]).toBe("week");
    expect([SCREEN_OF_MISSING["goal"], SCREEN_OF_MISSING["targetWeightKg"], SCREEN_OF_MISSING["pace"]]).toEqual(["about", "week", "week"]);
    for (const food of ["diet", "mealsPerDay"]) {
      expect(SCREEN_OF_MISSING[food], food).toBeUndefined();
      expect(missingSetupAnswerSchema.safeParse(food).success, food).toBe(false);
      expect(missingPlanInputSchema.safeParse(food).success, food).toBe(false);
    }
  });

  it("names the health question as open until it is answered, and never a food answer", () => {
    expect(openSetupAnswers([], { ...SHORT, health: health(false) })).toEqual(["health"]);
    expect(openSetupAnswers(["dayActivity"], { ...SHORT, dayActivity: null, health: health(false) })).toEqual(["dayActivity", "health"]);
    // A list from a server that still named them would not bring them back: only the plan's own keys pass.
    expect(openSetupAnswers(["health"], SHORT)).toEqual([]);
  });

  it("lists every answer on Your plan once setup is finished (setup itself lists none since 43b)", () => {
    expect(answerRows(SHORT, "metric").map((r) => [r.title, r.value])).toEqual([
      ["Your goal", "Lose weight"],
      ["About you", "Asha · 32 years · Female · 173 cm · 70.1 kg"],
      ["Your target", "65.0 kg · Steady, about 0.5 kg a week"],
      ["Your week", "4 days a week · 45 minutes · Mostly sitting"],
      ["Health", "No"],
      ["Your training", NOT_ANSWERED],
      ["Equipment", NOT_ANSWERED],
      ["Food", NOT_ANSWERED],
    ]);
    const later = { ...SHORT, fitnessLevel: "beginner" as const, trainingPlaces: ["gym" as const], availableEquipment: ["dumbbells" as const], diet: "vegetarian" as const, mealsPerDay: 3 };
    expect(answerRows(later, "metric").slice(5).map((r) => [r.title, r.value])).toEqual([
      ["Your training", "Beginner"],
      ["Equipment", "Gym · Dumbbells"],
      ["Food", "Vegetarian, no eggs · 3 meals a day"],
    ]);
    // Your week is one answer of three: with the day missing it reads as not answered, never as half a line.
    expect(answerRows({ ...SHORT, dayActivity: null }, "metric").find((r) => r.id === "week")?.value).toBe(NOT_ANSWERED);
  });
});

describe("the equipment and the diets, after Kd's click-through (14f)", () => {
  const PIECES = equipmentSchema.options.filter((v) => v !== "none");

  it("offers every stored value, in one list, with the five of before kept as they were", () => {
    expect(EQUIPMENT.map((e) => e.value).sort()).toEqual([...equipmentSchema.options].sort());
    for (const kept of ["none", "dumbbells", "resistance_bands", "kettlebells", "pull_up_bar"] as const) {
      expect(equipmentSchema.safeParse(kept).success, kept).toBe(true);
    }
    expect(EQUIPMENT.map((e) => e.label)).toEqual([
      "No equipment", "Dumbbells", "Barbell", "Kettlebells", "Bench", "Pull-up bar", "Resistance bands",
      "Cable machine", "Weight machines", "Smith machine", "Jump rope", "Exercise mat", "Cardio machines",
    ]);
  });

  it("Full gym ticks every piece, and pressed again with all of them ticked, none; No equipment stands alone", () => {
    expect(toggleFullGym([])).toEqual(PIECES);
    expect(toggleFullGym(["none"])).toEqual(PIECES);
    expect(toggleFullGym(["dumbbells", "bench"])).toEqual(PIECES);
    expect(toggleFullGym(PIECES)).toEqual([]);
    expect(fullGym(PIECES)).toBe(true);
    // One piece taken out is no longer the full gym.
    const less = toggleEquipment(PIECES, "mat");
    expect(fullGym(less)).toBe(false);
    expect(less).not.toContain("mat");
    // No equipment clears every piece, and any piece clears it.
    expect(toggleEquipment(PIECES, "none")).toEqual(["none"]);
    expect(toggleEquipment(["none"], "barbell")).toEqual(["barbell"]);
  });

  it("a full gym reads as Full gym in Your plan, and anything less names its pieces", () => {
    const row = (kit: readonly (typeof PIECES)[number][]) =>
      answerRows({ ...SHORT, fitnessLevel: "beginner", trainingPlaces: ["gym"], availableEquipment: [...kit] }, "metric").find((r) => r.id === "equipment")?.value;
    expect(row(PIECES)).toBe(`Gym · ${FULL_GYM}`);
    expect(row(["dumbbells", "barbell", "bench"])).toBe("Gym · Dumbbells · Barbell · Bench");
  });

  it("names both vegetarians plainly, as the US and India both read them; what each allows is unchanged", () => {
    expect(DIETS.map((d) => [d.value, d.label, d.desc])).toEqual([
      ["vegetarian", "Vegetarian, no eggs", "No meat, fish or eggs. Milk and dairy are fine"],
      ["vegetarian_eggs", "Vegetarian, eats eggs", "No meat or fish. Eggs and dairy are fine"],
      ["non_vegetarian", "No restrictions", "Meat, fish, eggs and dairy"],
      ["vegan", "Vegan", "No animal food"],
    ]);
  });
});

describe("You're all set's Your target (43b): the server's own plan, never the pace picked where the plan differs", () => {
  /** The api's golden person (users.onboarding.routes.test.ts): 70 kg to 65 kg at the steady pace. */
  const PLAN: PlanNumbers = {
    restingBurnKcal: 1420,
    dailyBurnKcal: 1817,
    targetKcal: 1267,
    dailyChangeKcal: -550,
    dailyChangeKcalByPace: { gentle: -275, steady: -550, brisk: -617 },
    proteinG: 140,
    carbsG: 98,
    fatG: 35,
    plannedTargetKg: 65,
    daysToTarget: 70,
    finishDate: "2026-11-19",
    flags: [],
    workings: {
      resting: { formula: "female", weightKg: 70, heightCm: 165, age: 30, constant: -161, kcal: 1420 },
      day: { activity: "sitting", factor: 1.2, kcal: 1704 },
      training: { kcalPerKgHour: 5, weightKg: 70, trainingDays: 3, sessionMinutes: 45, kcal: 113 },
      change: { pace: "steady", kgPerWeek: 0.5, kcalPerKg: 7700, kcal: -550 },
      beforeFloorKcal: 1267,
      floorKcal: 1200,
      protein: { gPerKg: 2, weightKg: 70, referenceBmi: null, wantedG: 140, buildMuscle: false },
      fatShare: 0.25,
      carbsFloorG: 50,
      finish: { kgToMove: 5, kcalPerKg: 7700 },
    },
  };
  const keeps: PlanNumbers = { ...PLAN, dailyChangeKcal: 0, plannedTargetKg: 70, daysToTarget: null, finishDate: null, workings: { ...PLAN.workings, change: null, finish: null } };
  const CASES: [string, PlanNumbers, "metric" | "imperial", ReturnType<typeof targetBox>][] = [
    ["the steady pace, in kilograms", PLAN, "metric", { from: "70.0", to: "65.0 kg", rate: "About 0.5 kg a week" }],
    ["the steady pace, in pounds", PLAN, "imperial", { from: "154.3", to: "143.3 lb", rate: "About 1.1 lb a week" }],
    ["slowed by the calorie floor: the plan's own rate, 5 kg in 175 days", { ...PLAN, daysToTarget: 175, flags: [{ code: "calorie_floor_applied", floorKcal: 1200 }] }, "metric", { from: "70.0", to: "65.0 kg", rate: "About 0.2 kg a week" }],
    ["slowed so far that it is under a tenth a week: 1 kg in 400 days", { ...PLAN, daysToTarget: 400, plannedTargetKg: 69, workings: { ...PLAN.workings, finish: { kgToMove: 1, kcalPerKg: 7700 } }, flags: [{ code: "calorie_floor_applied", floorKcal: 1200 }] }, "metric", { from: "70.0", to: "69.0 kg", rate: "Less than 0.1 kg a week" }],
    ["the same in pounds", { ...PLAN, daysToTarget: 400, plannedTargetKg: 69, workings: { ...PLAN.workings, finish: { kgToMove: 1, kcalPerKg: 7700 } }, flags: [{ code: "calorie_floor_applied", floorKcal: 1200 }] }, "imperial", { from: "154.3", to: "152.1 lb", rate: "Less than 0.1 lb a week" }],
    ["a plan that keeps the weight (Keep, under 18, a health yes)", keeps, "metric", null],
    ["a plan with no days to its target", { ...PLAN, daysToTarget: null }, "metric", null],
  ];
  it.each(CASES)("%s", (_case, plan, units, box) => {
    expect(targetBox(plan, units)).toEqual(box);
  });
  it("Your week's words", () => {
    expect(workoutsCount({ trainingDays: 1, sessionMinutes: 30 })).toEqual({ count: "1 day a week", each: "30 minutes per workout" });
    expect(workoutsCount({ trainingDays: 3, sessionMinutes: 45 })).toEqual({ count: "3 days a week", each: "45 minutes per workout" });
    expect(workoutsCount({ trainingDays: 3, sessionMinutes: null })).toBeNull();
  });
});

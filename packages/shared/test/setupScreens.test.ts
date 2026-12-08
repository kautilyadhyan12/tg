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
  it("asks five screens and the plan of someone changing their weight, four of someone keeping it", () => {
    expect(ids(visibleScreens(SHORT))).toEqual(["goal", "about", "target", "week", "health", "gym", "plan"]);
    expect(ids(visibleScreens({ ...SHORT, weightGoal: "gain" }))).toEqual(["goal", "about", "target", "week", "health", "gym", "plan"]);
    expect(ids(visibleScreens({ ...SHORT, weightGoal: "maintain" }))).toEqual(["goal", "about", "week", "health", "gym", "plan"]);
    // Before the weight choice the target stays in the list, so the step count does not jump.
    expect(ids(visibleScreens({}))).toEqual(["goal", "about", "target", "week", "health", "gym", "plan"]);
  });

  it("keeps every screen: the three asked later are listed after the ones setup asks, none dropped", () => {
    expect([...ASKED_LATER]).toEqual(["training", "equipment", "food"]);
    expect(ids(allScreens(SHORT))).toEqual(["goal", "about", "target", "week", "health", "training", "equipment", "food", "gym", "plan"]);
    expect(ids(SCREENS)).toEqual(ids(allScreens(SHORT)));
    for (const later of ASKED_LATER) expect(ids(visibleScreens(SHORT)), later).not.toContain(later);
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
    expect(firstOpenScreen(answers)).toBe(screen);
    expect([...reachableScreens(answers)]).toContain(screen);
    expect([...reachableScreens(answers)]).not.toContain("plan");
  });

  it("sends every answer the server can name as missing to a screen setup asks", () => {
    for (const key of missingSetupAnswerSchema.options) {
      const screen = SCREEN_OF_MISSING[key];
      expect(screen, key).toBeDefined();
      expect(ids(visibleScreens(SHORT)), key).toContain(screen);
    }
    // The normal day is asked on Your week since 14f; the food answers are no part of a finish.
    expect(SCREEN_OF_MISSING["dayActivity"]).toBe("week");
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

  it("lists setup's own answers while setting up, and every answer once it is finished", () => {
    expect(answerRows(SHORT, "metric").map((r) => [r.title, r.value])).toEqual([
      ["Your goal", "Lose weight"],
      ["About you", "Asha · 32 years · Female · 173 cm · 70.1 kg"],
      ["Your target", "65.0 kg · Steady, about 0.5 kg a week"],
      ["Your week", "4 days a week · 45 minutes · Mostly sitting"],
      ["Health", "No"],
    ]);
    expect(answerRows(SHORT, "metric", true).map((r) => [r.title, r.value])).toEqual([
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
    expect(answerRows(later, "metric", true).slice(5).map((r) => [r.title, r.value])).toEqual([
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
      answerRows({ ...SHORT, fitnessLevel: "beginner", trainingPlaces: ["gym"], availableEquipment: [...kit] }, "metric", true).find((r) => r.id === "equipment")?.value;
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

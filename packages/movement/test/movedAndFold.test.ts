// Three things a movement file may say since the chest flies (ROADMAP 54n-ii): how far a measure MOVED from where the person stood
// ready, how far a joint FOLDS as a share of how far the drive went, and a rule asked ONLY of some reps (`movementDefinition.ts`).
// What each decides on a rep is drawn in flies.test.ts; here, a file that would read nothing, or the wrong thing, is refused.
import { describe, expect, it } from "vitest";
import { movementRuleSchema, type Movement, type MovementRule } from "@app/shared/movement";
import { checkMovement, movementOnSide } from "../src/movement/matcher.js";
import { readMovement } from "../scripts/movementCheck.js";

const FLY = readMovement("chest-fly");
const CURL = readMovement("curl");
const FOLD = { kind: "fold", measures: ["both elbows"] } as const;
const OPENED = { kind: "moved", measures: ["hands apart"] } as const;
const ONLY = { read: FOLD, atMost: 0.9, from: "This test." };
const RULE = { name: "hands do not open", role: "match", at: "bottom", read: OPENED, atMost: 0.9, seen: "when-seen", from: "This test." } as const;
const refused = (rule: object): string[] => {
  const r = movementRuleSchema.safeParse(rule);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("a rule asked only of some reps", () => {
  it("is a match rule read at the bottom or over the lower half, where seen", () => {
    expect([refused({ ...RULE, only: ONLY }), refused({ ...RULE, at: "lower half", only: ONLY })]).toEqual([[], []]);
    const asked = "only a match rule read at the bottom or over the lower half, where seen, is asked of some reps only";
    expect(refused({ ...RULE, seen: "or another movement", only: ONLY })).toEqual([asked]);
    expect(refused({ ...RULE, role: "count", short: "Go lower to count.", only: ONLY })).toEqual([asked]);
    expect(refused({ ...RULE, at: "rep", only: { ...ONLY, read: OPENED } })).toEqual([asked]);
  });

  it("has exactly one bound, on a reading of the body or of the drive", () => {
    expect(refused({ ...RULE, only: { ...ONLY, atLeast: 0.1 } })).toEqual(["what a rule is asked only of has exactly one bound"]);
    expect(refused({ ...RULE, only: { read: FOLD, from: "This test." } })).toEqual(["what a rule is asked only of has exactly one bound"]);
    for (const read of [{ kind: "change", measures: ["trunk lean"] }, { kind: "time" }, { kind: "lift", points: "feet" }]) {
      expect(refused({ ...RULE, only: { ...ONLY, read } })).toEqual(["what a rule is asked only of is how far the drive went, a body measure, or one against where the person stood"]);
    }
  });
});

describe("a joint's fold, a share of how far the drive went", () => {
  it("is read at the bottom or over the lower half, never over the whole rep, where the drive has gone nowhere yet", () => {
    const message = "a fold is a share of how far the drive went, so it is read at the bottom or over the lower half";
    expect([refused({ ...RULE, read: FOLD }), refused({ ...RULE, read: FOLD, at: "lower half" })]).toEqual([[], []]);
    expect(refused({ ...RULE, read: FOLD, at: "rep" })).toEqual([message]);
  });

  it("is of angles, against a drive that is one, in the rule and in what it is asked only of; a measure the engine does not have is refused in both", () => {
    const withRule = (rule: MovementRule, movement: Movement = FLY): (() => void) => () => { checkMovement({ ...movement, rules: [...movement.rules, rule] }); };
    const rule = (over: Partial<MovementRule>): MovementRule => ({ ...RULE, read: { kind: "moved", measures: ["hands apart"] }, name: "this test", ...over });
    const fold = (measure: string): MovementRule["read"] => ({ kind: "fold", measures: [measure] });
    expect(withRule(rule({ read: fold("both elbows"), only: { ...ONLY, read: fold("both hips") } }))).not.toThrow();
    expect(withRule(rule({ read: fold("hands apart") }))).toThrow('"this test" folds hands apart, not an angle');
    expect(withRule(rule({ only: { ...ONLY, read: fold("hands apart") } }))).toThrow('"this test" folds hands apart, not an angle');
    expect(withRule(rule({ read: fold("both elbows") }), readMovement("squat"))).toThrow("the drive, hips height, is not one");
    expect(withRule(rule({ only: { ...ONLY, read: { kind: "moved", measures: ["wings apart"] } } }))).toThrow("names measures the engine does not have: wings apart");
  });
});

it("a movement driven by each side reads a rule, and what it is asked only of, on that side alone", () => {
  const rule: MovementRule = { ...RULE, name: "this test", read: { kind: "moved", measures: ["forearms lean"] }, only: { read: { kind: "fold", measures: ["both elbows"] }, atMost: 0.9, from: "This test." } };
  const left = movementOnSide({ ...CURL, rules: [...CURL.rules, rule] }, "left").rules.find((r) => r.name === "this test");
  expect([left?.read, left?.only?.read]).toEqual([{ kind: "moved", measures: ["left forearm lean"] }, { kind: "fold", measures: ["left elbow"] }]);
});

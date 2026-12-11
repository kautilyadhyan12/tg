// Coaches on a business's website, and its parts since Q11 (ROADMAP Stage 2 item 29; spec Part 3 §16.11).
import { describe, expect, it } from "vitest";
import {
  COACHES_WORDS,
  GYM_PAGE_MAX_COACHES,
  GYM_PAGE_MAX_PHOTOS,
  GYM_PAGE_PARTS,
  coachOfSpot,
  coachProblem,
  coachSpot,
  coachesWords,
  gymPageCoachesSchema,
  gymPagePhotoSpotSchema,
  isCoachSpot,
  isPhotoPlace,
  isSectionPart,
  orgTypeSchema,
  partWords,
  photoPlaceFullWords,
  photosPerSpot,
  publicGymCoachSchema,
  tidyCoach,
  type GymPageCoach,
} from "../src/index.js";

const ID = "3f1c2a4e-1b2c-4d5e-8f90-1234567890ab";
const OTHER = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const STAFF = "0b6f3d7e-2a1c-4e5f-9a8b-7c6d5e4f3a2b";
const coach = (more: Partial<GymPageCoach> = {}): GymPageCoach => ({ id: ID, staffUserId: null, name: "Sam", role: "", words: "", agreed: false, version: null, ...more });

describe("coaches", () => {
  it("each kind of business has its own word for them, and a kind the list does not have reads as a gym's", () => {
    expect(Object.keys(COACHES_WORDS).sort()).toEqual([...orgTypeSchema.options].sort());
    expect(coachesWords("yoga_studio")).toEqual({ title: "Teachers", one: "teacher" });
    expect(coachesWords("clinic")).toEqual({ title: "Our team", one: "team member" });
    expect(coachesWords("spaceship")).toEqual(COACHES_WORDS.gym);
    expect(coachesWords(null)).toEqual(COACHES_WORDS.gym);
    expect(partWords("coaches", "pilates_studio")).toBe("Instructors");
    expect(partWords("classes", "pilates_studio")).toBe("Classes");
  });

  it("a list holds each coach and each member of staff once, twelve at most", () => {
    expect(gymPageCoachesSchema.safeParse([coach(), coach({ id: OTHER })]).success).toBe(true);
    expect(gymPageCoachesSchema.safeParse([coach(), coach()]).success).toBe(false);
    // One person is one coach, however their id is written.
    const twice = [coach({ staffUserId: STAFF }), coach({ id: OTHER, staffUserId: STAFF.toUpperCase() })];
    expect(gymPageCoachesSchema.safeParse(twice).success).toBe(false);
    // Two typed coaches are two people.
    expect(gymPageCoachesSchema.safeParse([coach(), coach({ id: OTHER })]).success).toBe(true);
    const many = Array.from({ length: GYM_PAGE_MAX_COACHES + 1 }, (_, i) => coach({ id: `${ID.slice(0, -2)}${String(i).padStart(2, "0")}` }));
    expect(gymPageCoachesSchema.safeParse(many.slice(0, GYM_PAGE_MAX_COACHES)).success).toBe(true);
    expect(gymPageCoachesSchema.safeParse(many).success).toBe(false);
    // An id in capitals is not one the database writes back.
    expect(gymPageCoachesSchema.safeParse([coach({ id: ID.toUpperCase() })]).success).toBe(false);
    // Each coach goes with the version the window loaded (none for one added there); a Save without it is refused.
    expect(gymPageCoachesSchema.safeParse([coach({ version: 4 })]).success).toBe(true);
    for (const version of [0, 1.5, "4", undefined]) expect(gymPageCoachesSchema.safeParse([{ ...coach(), version }]).success).toBe(false);
  });

  it("a coach is kept tidied, and one with no name cannot be kept", () => {
    expect(tidyCoach(coach({ name: "  Sam \n O. ", role: " Head   coach ", words: "Line one  \n\n\n\nLine two  " }))).toMatchObject({
      name: "Sam O.",
      role: "Head coach",
      words: "Line one\n\nLine two",
    });
    expect(coachProblem(coach({ name: " \t " }))).toBe("needs_name");
    expect(coachProblem(coach())).toBeNull();
    // A visitor is never sent a coach without a name, nor anything about their account.
    expect(publicGymCoachSchema.safeParse({ id: ID, name: "", role: "", words: "" }).success).toBe(false);
    expect(publicGymCoachSchema.safeParse({ id: ID, name: "Sam", role: "", words: "", staffUserId: STAFF }).success).toBe(false);
  });

  it("a coach's photo is one, in a spot of its own that is never a place or a section", () => {
    const spot = coachSpot(ID);
    expect(spot).toBe(`coach:${ID}`);
    expect(coachOfSpot(spot)).toBe(ID);
    expect(isCoachSpot(spot)).toBe(true);
    expect(isPhotoPlace(spot)).toBe(false);
    expect(photosPerSpot(spot)).toBe(1);
    expect(photosPerSpot(ID)).toBe(3);
    for (const other of [ID, "main", "about", `coach:${ID.toUpperCase()}`, "coach:", `coach:${ID}x`, `xcoach:${ID}`]) expect(coachOfSpot(other)).toBeNull();
    expect(gymPagePhotoSpotSchema.safeParse(spot).success).toBe(true);
    expect(gymPagePhotoSpotSchema.safeParse(`coach:${ID.toUpperCase()}`).success).toBe(false);
    expect(photoPlaceFullWords(spot, "Sam")).toBe("Sam already has a photo. Remove it to add another.");
    // Every place and section full, and one photo for each coach.
    expect(GYM_PAGE_MAX_PHOTOS).toBe(10 + 6 * 3 + GYM_PAGE_MAX_COACHES);
  });

  it("Classes and the coaches are parts of the page like the others, never taken for a section", () => {
    expect(GYM_PAGE_PARTS).toEqual(["about", "highlights", "memberships", "classes", "facilities", "coaches", "faq", "hours"]);
    expect(isSectionPart("coaches")).toBe(false);
    expect(isSectionPart("classes")).toBe(false);
  });
});

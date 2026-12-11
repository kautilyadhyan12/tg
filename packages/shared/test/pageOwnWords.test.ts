import { describe, expect, it } from "vitest";
import {
  GYM_PAGE_PARTS,
  dayAfter,
  emptyHighlight,
  emptyQuestion,
  hasBlank,
  highlightProblem,
  offerProblem,
  offerShows,
  questionProblem,
  setGymPageRequestSchema,
  tidyAnswer,
  tidyHighlight,
} from "../src/gymPage.js";

// The business's own words on its website (ROADMAP Stage 2 item 29, Q9-b; spec Part 3 §16.11): Why choose us, a special
// offer with its last day, and questions and answers. The blanks are tested against the world: the ideas in Kd's own wording
// list (2026-12-10) as he wrote them, with their blanks, and words a business really writes that carry no blank.

describe("a blank left from an idea", () => {
  // From Kd's list, as written: each must be filled in before a visitor can read it.
  const IDEAS_WITH_BLANKS = [
    "Convenient parking available at [location]",
    "Open [days and operating hours]",
    "We offer [monthly, annual, off-peak or flexible] memberships, starting from [price].",
    "Classes limited to [number] participants",
    "Sessions led by [instructor qualifications]",
    "[Hatha, Vinyasa and Yin] classes",
    "Individual sessions with [instructor]",
    "Please bring [required items]. We provide [mats, blocks, straps and other props] for students.",
    "We recommend comfortable fitted clothing and [grip socks, if required].",
    "Sessions are available at [gym or studio location], [client's home] or [online], depending on the selected training option.",
    "Training plans based on [client priorities]",
    "Flexible packages of [number] sessions",
    "We are open [days] from [opening time] to [closing time].",
    // A blank half filled in still has its brackets.
    "Starting from £29 [per month or per week]",
    "[]",
  ];
  // What businesses write with no blank: brackets of other kinds, a lone bracket, prices, times and signs.
  const OWN_WORDS = [
    "Free weights, racks and resistance machines",
    "Open 24/7 (staffed 6am–10pm)",
    "Memberships from £29/month {no contract}",
    "Bring a towel <and> a water bottle",
    "Classes: Mon–Fri 6:00, 7:00 & 18:30",
    "Our [ladies-only area is upstairs",
    "Grip socks required]",
    "Café & juice bar — 10% off for members",
    "योग कक्षाएं हर सुबह",
    "Clases de spinning todos los días",
    "",
  ];

  it.each(IDEAS_WITH_BLANKS)("%s has a blank", (text) => {
    expect(hasBlank(text)).toBe(true);
  });
  it.each(OWN_WORDS)("%s has none", (text) => {
    expect(hasBlank(text)).toBe(false);
  });
  // An answer keeps its lines, and an owner splits a long idea with Enter, inside its blank too: still a blank, never online.
  it.each([
    "We offer [monthly,\nannual or off-peak] memberships, starting from [price].",
    "Memberships start from [price\n].",
    "Bring [a towel\nand water]",
  ])("a blank broken over lines is still a blank: %j", (text) => {
    expect(hasBlank(text)).toBe(true);
    expect(questionProblem({ question: "What membership options are available?", answer: text })).toBe("blank");
  });
});

describe("a highlight", () => {
  it.each([
    ["a title and a line", { title: "Strength equipment", line: "Free weights, racks and resistance machines" }, null],
    ["a title alone", { title: "Free parking", line: "" }, null],
    ["a line with no title", { title: "  ", line: "Guided introduction" }, "needs_title"],
    ["a blank in its line", { title: "On-site parking", line: "Convenient parking available at [location]" }, "blank"],
    ["a blank in its title", { title: "[Number] coaches", line: "All qualified" }, "blank"],
  ] as const)("%s", (_case, h, problem) => {
    expect(highlightProblem(h)).toBe(problem);
  });
  it("is kept on one line, its spaces tidied; an empty one is dropped, not refused", () => {
    expect(tidyHighlight({ title: "  Strength\n equipment ", line: "Free\tweights " })).toEqual({ title: "Strength equipment", line: "Free weights" });
    expect(emptyHighlight({ title: " ", line: "\n" })).toBe(true);
    expect(emptyHighlight({ title: "", line: "x" })).toBe(false);
  });
});

describe("a question and its answer", () => {
  it.each([
    ["both", { question: "Can I visit first?", answer: "Yes, book a tour." }, null],
    ["no answer", { question: "Can I visit first?", answer: " \n " }, "needs_answer"],
    ["no question", { question: "", answer: "Yes." }, "needs_question"],
    ["a blank in the answer", { question: "How much is it?", answer: "Memberships start from [price]." }, "blank"],
    ["a blank in the question", { question: "Do you have [facility]?", answer: "Yes." }, "blank"],
  ] as const)("%s", (_case, q, problem) => {
    expect(questionProblem(q)).toBe(problem);
  });
  it("an answer keeps its lines, with no more than one empty line between two", () => {
    expect(tidyAnswer("  Yes.\r\n\r\n\r\n\r\n  Call   us.\n\tOr email.  ")).toBe("Yes.\n\nCall us.\nOr email.");
    expect(emptyQuestion({ question: " ", answer: "" })).toBe(true);
  });
});

describe("the special offer's last day, in the business's own calendar", () => {
  const OFFER = { title: "No joining fee", line: "", ends: "2027-01-31" };
  it.each([
    ["ends today", "2027-01-31", null],
    ["ends tomorrow", "2027-01-30", null],
    ["ended yesterday", "2027-02-01", "offer_past"],
    ["ends exactly a year on", "2026-01-31", null],
    ["ends a year and a day on", "2026-01-30", "offer_far"],
  ] as const)("%s", (_case, today, problem) => {
    expect(offerProblem(OFFER, today)).toBe(problem);
  });
  it("a title is needed, and a blank in it or its line is refused", () => {
    expect(offerProblem({ ...OFFER, title: " " }, "2027-01-01")).toBe("offer_needs_title");
    expect(offerProblem({ ...OFFER, title: "[number]% off" }, "2027-01-01")).toBe("blank");
    expect(offerProblem({ ...OFFER, line: "Ends [date]" }, "2027-01-01")).toBe("blank");
  });
  it("shows through its last day and never after", () => {
    expect(offerShows(OFFER, "2027-01-30")).toBe(true);
    expect(offerShows(OFFER, "2027-01-31")).toBe(true);
    expect(offerShows(OFFER, "2027-02-01")).toBe(false);
    expect(offerShows(OFFER, "2028-01-01")).toBe(false);
    expect(offerShows(null, "2027-01-01")).toBe(false);
  });
  it("a year on counts the days of the calendar, a leap day included", () => {
    expect(dayAfter("2027-02-01", 365)).toBe("2028-02-01");
    expect(dayAfter("2028-02-01", 365)).toBe("2029-01-31");
    expect(dayAfter("2028-02-28", 1)).toBe("2028-02-29");
    expect(dayAfter("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("a day that is not a real day is refused before it is read", () => {
    const base = { shown: true, about: "", facilities: [], ownFacilities: [] };
    expect(setGymPageRequestSchema.safeParse({ ...base, offer: { ...OFFER, ends: "2027-02-30" } }).success).toBe(false);
    expect(setGymPageRequestSchema.safeParse({ ...base, offer: { ...OFFER, ends: "31/01/2027" } }).success).toBe(false);
    expect(setGymPageRequestSchema.safeParse({ ...base, offer: OFFER }).success).toBe(true);
    expect(setGymPageRequestSchema.safeParse({ ...base, offer: null }).success).toBe(true);
  });
});

describe("the parts", () => {
  it("Why choose us follows About us, and the questions come before the opening hours", () => {
    expect(GYM_PAGE_PARTS).toEqual(["about", "highlights", "memberships", "classes", "facilities", "coaches", "faq", "hours"]);
  });
  it("no more than four highlights and eight questions are taken", () => {
    const base = { shown: true, about: "", facilities: [], ownFacilities: [] };
    const h = { title: "A", line: "" };
    const q = { question: "Q?", answer: "A." };
    expect(setGymPageRequestSchema.safeParse({ ...base, highlights: [h, h, h, h] }).success).toBe(true);
    expect(setGymPageRequestSchema.safeParse({ ...base, highlights: [h, h, h, h, h] }).success).toBe(false);
    expect(setGymPageRequestSchema.safeParse({ ...base, questions: Array.from({ length: 8 }, () => q) }).success).toBe(true);
    expect(setGymPageRequestSchema.safeParse({ ...base, questions: Array.from({ length: 9 }, () => q) }).success).toBe(false);
  });
});

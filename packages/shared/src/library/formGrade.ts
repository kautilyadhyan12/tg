// A form score's grade (job 64b-ii-b): the ladder the old web app showed after a workout (`formGrade` in
// its gamificationApi.js, deleted 2026-12-07), its letters and words kept as they were. Pure.

/** Each grade from the top, with the least score that earns it. */
export const FORM_GRADES = [
  { least: 90, grade: "A+", word: "Excellent" },
  { least: 80, grade: "A", word: "Great" },
  { least: 70, grade: "B", word: "Good" },
  { least: 60, grade: "C", word: "Needs work" },
  { least: 0, grade: "D", word: "Keep practicing" },
] as const;

export type FormGrade = (typeof FORM_GRADES)[number];

/** The grade of a form score from 0 to 100; null for none, and for anything that is not a whole number from 0 to 100:
 *  a workout the camera did not judge is never given a grade, least of all a D. */
export function formGrade(score: number | null): FormGrade | null {
  if (score === null || !Number.isInteger(score) || score < 0 || score > 100) return null;
  return FORM_GRADES.find((g) => score >= g.least) ?? null;
}

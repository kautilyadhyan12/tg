// A gym's run plan in words (ROADMAP Stage 5 37w; spec Part 6 §16.6), the same words the console shows the
// coach (`apps/web/src/pages/console/runPlansView.js`), so the coach and the member read one thing the same
// way. Distances in the member's own units. Pure.
import { C25K_RUNS_A_WEEK, c25kParts, type GymRunDay, type GymRunToDo, type GymRunEffort, type MemberGymRunPlan, type Units } from "@app/shared";
import { planDistance, totalSeconds, walkRunWords } from "./runPlanWords";

const NBSP = " ";

/** "1 min", "1½ min", "28½ min", "1 h 30 min". */
export function gymMinutes(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)}${NBSP}min`;
  }
  const whole = Math.floor(seconds / 60);
  const half = seconds % 60 >= 30;
  return `${whole === 0 && half ? "" : String(whole)}${half ? "½" : ""}${NBSP}min`;
}
/** "45 s", "2 min", "1 min 30 s". */
const gymSeconds = (s: number): string => (s < 60 ? `${String(s)} s` : s % 60 === 0 ? gymMinutes(s) : `${String(Math.floor(s / 60))} min ${String(s % 60)} s`);

/** One repeat, as a track measures it: "400 m", "1 km", or its time. */
const repText = (each: { m: number } | { s: number }): string => ("m" in each ? (each.m >= 1000 ? `${String(each.m / 1000)} km` : `${String(each.m)} m`) : gymSeconds(each.s));

const KIND_NAMES = { easy: "Easy run", long: "Long run", steady: "Tempo run", fast: "Interval run", walk_run: "Walk and run" } as const;
/** The names a week's line uses, after its first word. */
const SHORT_NAMES = { easy: "easy", long: "long", steady: "tempo", fast: "intervals", walk_run: "walk and run" } as const;

/** Couch to 5K's runs: "Week 1 · Run 1". */
const c25kName = (index: number): string => `Week ${String(Math.floor(index / C25K_RUNS_A_WEEK) + 1)} · Run ${String((index % C25K_RUNS_A_WEEK) + 1)}`;

/** A day's name: "Easy run · 5 km", "Easy run · 30 min", "Interval run · 6 × 400 m",
 *  "Walk and run · Week 1 · Run 1 · 28½ min". */
export function gymRunTitle(day: GymRunDay, units: Units): string {
  if (day === null) return "Not planned yet";
  if (day.kind === "rest") return "Rest day";
  return `${KIND_NAMES[day.kind]} · ${gymRunAmount(day, units)}`;
}

/** How long a run is, after its name: "5 km", "30 min", "6 × 400 m", "Week 1 · Run 1 · 28½ min". */
function gymRunAmount(run: GymRunToDo, units: Units): string {
  if (run.kind === "walk_run") return `${c25kName(run.index)} · ${gymMinutes(totalSeconds(c25kParts(run.index)))}`;
  if ("go" in run) return "m" in run.go ? planDistance(run.go.m, units) : gymMinutes(run.go.s);
  return `${String(run.reps.count)} × ${repText(run.reps.each)}`;
}

/** How the run goes, in one line, where it has parts: "10 min warm-up, 6 × 400 m with 90 s recovery, 10 min
 *  cool-down", or the walks and runs; null for a run that is one length. */
export function gymRunParts(day: GymRunDay): string | null {
  if (day === null || day.kind === "rest" || "go" in day) return null;
  if (day.kind === "walk_run") return walkRunWords(c25kParts(day.index));
  const r = day.reps;
  return [
    ...(day.warmS > 0 ? [`${gymMinutes(day.warmS)} warm-up`] : []),
    `${String(r.count)} × ${repText(r.each)}${r.count > 1 && r.restS > 0 ? ` with ${gymSeconds(r.restS)} recovery` : ""}`,
    ...(day.coolS > 0 ? [`${gymMinutes(day.coolS)} cool-down`] : []),
  ].join(", ");
}

/** By the talk test, the console's own words. */
export const EFFORT_WORDS: Record<GymRunEffort, { name: string; line: string }> = {
  easy: { name: "Easy", line: "you can talk in full sentences" },
  steady: { name: "Steady", line: "comfortably hard, a few words at a time" },
  hard: { name: "Hard", line: "only a word or two" },
};
/** How many of the three bars are lit. */
export const EFFORT_BARS: Record<GymRunEffort, number> = { easy: 1, steady: 2, hard: 3 };

/** "Intervals 7 × 2 min, easy 30 min, easy 5 km, long 11 km": a week ahead in one line. */
export function gymWeekLine(days: readonly GymRunDay[], units: Units): string {
  const runs = days.filter(isGymRun);
  if (runs.length === 0) return days.every((d) => d === null) ? "Not planned yet" : "Rest week";
  const line = runs.map((r) => (r.kind === "walk_run" ? `walk and run ${gymMinutes(totalSeconds(c25kParts(r.index)))}` : `${SHORT_NAMES[r.kind]} ${gymRunAmount(r, units)}`)).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** "3 runs", "1 run". */
export const runsWord = (n: number): string => `${String(n)} ${n === 1 ? "run" : "runs"}`;
export const isGymRun = (d: GymRunDay): d is GymRunToDo => d !== null && d.kind !== "rest";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
/** "Monday 7 December": week 1's Monday, as a date is said. */
export function mondayWords(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `Monday ${String(d ?? 1)} ${MONTHS[(m ?? 1) - 1] ?? ""}`;
}

/** Who wrote it, and where the member is in it: "By Maya Okafor · Week 3 of 10"; before week 1 and once
 *  finished, its length: "By Maya Okafor · 10 weeks". The plan's name stands alone for a writer gone. */
export function gymPlanSub(plan: Pick<MemberGymRunPlan, "writtenBy" | "week" | "weeks">): string {
  const where = plan.week === null ? `${String(plan.weeks)} ${plan.weeks === 1 ? "week" : "weeks"}` : `Week ${String(plan.week)} of ${String(plan.weeks)}`;
  return plan.writtenBy === null ? where : `By ${plan.writtenBy} · ${where}`;
}

export const noGymRunPlanLine = (gymName: string): string => `${gymName} hasn’t given you a run plan.`;
/** After the plan's last week: its weeks have run out, which says nothing of the runs done (37w round one, L2). */
export const finishedLine = (planName: string): string => `You’ve reached the end of ${planName}.`;
export const nextPlanLine = (gymName: string): string => `Ask ${gymName} for your next plan.`;
export const startsLine = (startsOn: string): string => `Starts ${mondayWords(startsOn)}`;
/** Said beside a run past the 10 % line, never changing it (Frandsen and colleagues, BJSM 2025). */
export const OVER_LINE = "This run is more than 10% longer than your longest run in the last 30 days. Build up slowly.";
/** A week the coach has not planned a day of. */
export const notPlannedLine = (gymName: string): string => `${gymName} hasn’t planned this week yet.`;
export const runPlanEmailSubject = "Run plan";

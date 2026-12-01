import {
  C25K_RUNS_A_WEEK, GYM_RUN_PLAN_NAME_MAX, OWN_FAST_LEAST_M, OWN_RUN_LEAST_M, OWN_STEADY_LEAST_M, RUN_LONGEST_MOST_M, c25kParts, ownSessionOf, ownWeekM,
} from '@app/shared';

// THE RUN PLANS A GYM GIVES ITS MEMBERS, the console's words and rules (ROADMAP Stage 2 24c; spec Part 6
// §16.6). A plan is a week, Monday first, of a run or a rest day each day: the runs a member picks for
// their own week on the phone, by the names running apps give them (the phone's `runPlanWords.ts`), so
// the console and the phone say one thing the same way. Distances are kept in metres and shown in miles
// for a business in the United States, in kilometres elsewhere; the member's phone shows its own units.

export { GYM_RUN_PLAN_NAME_MAX };

const METRES_PER_MILE = 1609.344;
/** Where runners count in miles. */
const MILE_COUNTRIES = new Set(['US', 'LR', 'MM']);
export const unitsFor = (country) => (MILE_COUNTRIES.has(country ?? '') ? 'imperial' : 'metric');

/** The kinds a day can hold, in the phone's order; `null` is a rest day. */
export const RUN_KINDS = [
  { kind: null, name: 'Rest day' },
  { kind: 'easy', name: 'Easy run' },
  { kind: 'long', name: 'Long run' },
  { kind: 'steady', name: 'Tempo run' },
  { kind: 'fast', name: 'Interval run' },
  { kind: 'walk_run', name: 'Walk and run' },
];
export const kindName = (kind) => RUN_KINDS.find((k) => k.kind === kind)?.name ?? 'Run';

/** "5.5 km" or "3.4 mi": one place, never rounded up, as the phone writes it. */
export function distanceText(metres, units) {
  const per = units === 'imperial' ? METRES_PER_MILE : 1000;
  const tenths = Math.floor((metres / per) * 10) / 10;
  return `${tenths.toFixed(tenths % 1 === 0 ? 0 : 1)} ${units === 'imperial' ? 'mi' : 'km'}`;
}

const leastFor = (kind) => (kind === 'steady' ? OWN_STEADY_LEAST_M : kind === 'fast' ? OWN_FAST_LEAST_M : OWN_RUN_LEAST_M);

/** The distances offered: every half kilometre or half mile, each a whole 100 m, never under the kind's least
 *  (the phone's own list). */
export function distanceRows(kind, units) {
  const step = units === 'imperial' ? METRES_PER_MILE / 2 : 500;
  const rows = [];
  for (let i = 1; i * step <= RUN_LONGEST_MOST_M + 100; i += 1) {
    const m = Math.ceil((i * step) / 100) * 100;
    if (m >= leastFor(kind) && m <= RUN_LONGEST_MOST_M && rows.at(-1) !== m) rows.push(m);
  }
  return rows;
}

const nearest = (rows, m) => rows.reduce((best, r) => (Math.abs(r - m) < Math.abs(best - m) ? r : best), rows[0]);

/** Couch to 5K's 27 runs: "Week 1 · Run 1". */
export const C25K_COUNT = 27;
export const c25kName = (index) => `Week ${String(Math.floor(index / C25K_RUNS_A_WEEK) + 1)} · Run ${String((index % C25K_RUNS_A_WEEK) + 1)}`;

/** A day changed to another kind: a run keeps its distance where the kind allows it. */
export function runAs(kind, before, units) {
  if (kind === null) return null;
  if (kind === 'walk_run') return before?.kind === 'walk_run' ? before : { kind, index: 0 };
  const rows = distanceRows(kind, units);
  const wanted = before !== null && before.kind !== 'walk_run' ? before.m : kind === 'long' ? 10_000 : 5_000;
  return { kind, m: nearest(rows, wanted) };
}

/** "1 min", "1½ min", "28½ min". */
export function minutes(seconds) {
  const whole = Math.floor(seconds / 60);
  const half = seconds % 60 >= 30;
  return `${whole === 0 && half ? '' : String(whole)}${half ? '½' : ''}\u00a0min`;
}

const repDistance = (metres, units) => (metres === 1600 && units === 'imperial' ? '1 mi' : metres >= 1000 ? `${String(metres / 1000)} km` : `${String(metres)} m`);

function walkRunWords(parts) {
  const middle = parts.slice(1, -1);
  const runs = middle.filter((p) => p.kind === 'run');
  const walks = middle.filter((p) => p.kind === 'walk');
  const same = (list) => list.every((p) => p.s === list[0]?.s);
  let core;
  if (runs.length === 1 && walks.length === 0) core = `run ${minutes(runs[0]?.s ?? 0)}`;
  else if (runs.length > 1 && same(runs) && same(walks)) core = `alternate ${minutes(runs[0]?.s ?? 0)} running and ${minutes(walks[0]?.s ?? 0)} walking (${String(runs.length)} runs)`;
  else core = middle.map((p) => `${p.kind} ${minutes(p.s)}`).join(', ');
  return `${minutes(parts[0]?.s ?? 0)} warm-up walk, then ${core}, then ${minutes(parts.at(-1)?.s ?? 0)} cool-down walk`;
}

const totalSeconds = (parts) => parts.reduce((t, p) => t + p.s, 0);

/** A day's name: "Easy run · 3 km", "Walk and run · Week 1 · Run 1 · 30 min", "Rest day". */
export function runTitle(run, units) {
  if (run === null) return 'Rest day';
  if (run.kind === 'walk_run') return `Walk and run · ${c25kName(run.index)} · ${minutes(totalSeconds(c25kParts(run.index)))}`;
  return `${kindName(run.kind)} · ${distanceText(run.m, units)}`;
}

/** What the member will be guided through, in one line, as the phone says it: a tempo or interval run's
 *  repeats follow the week's distance, by feel, since a gym's plan carries no race time. */
export function runDetail(run, week, units) {
  if (run === null) return null;
  const session = ownSessionOf(run, ownWeekM(week));
  if (session.kind === 'walk_run') return walkRunWords(session.parts);
  if (session.kind === 'easy' || session.kind === 'long' || session.reps === null) return 'Easy, conversational pace';
  const reps = session.reps;
  const rep = repDistance(reps.m, units);
  const rest = reps.restS >= 60 ? minutes(reps.restS) : `${String(reps.restS)} s`;
  const how = session.kind === 'steady' ? 'at tempo pace (comfortably hard)' : 'at interval pace (hard but controlled)';
  if (reps.count === 1) return `Warm up, ${rep} ${how}, cool down`;
  return `Warm up, ${String(reps.count)} × ${rep} ${how} with ${rest} jog recovery, cool down`;
}

/** "3 runs · 11 km a week"; a walk and run is run by the clock, so only the runs' distance is counted. */
export function runsLine(runs, weekM, units) {
  if (runs === 0) return 'No runs yet';
  const n = `${String(runs)} ${runs === 1 ? 'run' : 'runs'} a week`;
  return weekM > 0 ? `${n} · ${distanceText(weekM, units)}` : n;
}

export const RUN_PLAN_WORDS = {
  none: 'No run plans yet. Write your first one with New run plan.',
  created: (name) => `${name} is ready. Pick a run for each day you want one.`,
  renamed: 'Name saved.',
  deleted: (name) => `${name} was deleted.`,
  daySaved: (day) => `${day} saved.`,
  deleteAsk: (name) => `Delete ${name}?`,
  leaveAsk: 'Save your changes?',
  leaveWhy: (day) => `Your change to ${day} isn’t saved yet.`,
  weekHeading: 'The week',
  weekNote: 'The same week repeats every week.',
  units: (units) => (units === 'imperial' ? 'Distances in miles.' : 'Distances in kilometres.'),
};

import {
  C25K_RUNS_A_WEEK, GYM_RUN_NOTE_MAX, GYM_RUN_PLAN_NAME_MAX, GYM_RUN_PLAN_WEEKS_MOST, RUN_LONGEST_MOST_M, c25kParts, effortOfKind, tooLongDays,
} from '@app/shared';
import { say } from '../../utils/ownWords';

// THE RUN PLANS A GYM GIVES ITS MEMBERS, the console's words and rules (ROADMAP Stage 2 24c; spec Part 6
// §16.6). A plan is 1 to 24 weeks, Monday first; each day is undecided, a rest day or a run with its effort
// and the coach's note. The kinds of run are named as running apps name them (the phone's
// `runPlanWords.ts`), so the console and the phone say one thing the same way. Distances are kept in metres
// and shown in the plan's own units.

export { GYM_RUN_NOTE_MAX, GYM_RUN_PLAN_NAME_MAX, GYM_RUN_PLAN_WEEKS_MOST, tooLongDays };

const METRES_PER_MILE = 1609.344;

/** What a day can be, in the phone's order. */
export const RUN_KINDS = [
  { kind: 'rest', name: 'Rest day' },
  { kind: 'easy', name: 'Easy run' },
  { kind: 'long', name: 'Long run' },
  { kind: 'steady', name: 'Tempo run' },
  { kind: 'fast', name: 'Interval run' },
  { kind: 'walk_run', name: 'Walk and run' },
];
export const kindName = (kind) => RUN_KINDS.find((k) => k.kind === kind)?.name ?? 'Run';

/** By the talk test, the words coaches use. */
export const EFFORTS = [
  { effort: 'easy', name: 'Easy', line: 'Easy: you can talk in full sentences.' },
  { effort: 'steady', name: 'Steady', line: 'Steady: comfortably hard, a few words at a time.' },
  { effort: 'hard', name: 'Hard', line: 'Hard: only a word or two.' },
];
export const effortLine = (effort) => EFFORTS.find((e) => e.effort === effort)?.line ?? '';

/** Where a new plan starts. */
export const STARTS = [
  { start: 'c25k', name: 'Couch to 5K', line: '9 weeks, 3 runs a week, for people new to running. The NHS plan, run for run.' },
  { start: '5k', name: '5K plan', line: '8 weeks, 4 runs a week, for runners who can already run for 30 minutes.' },
  { start: '10k', name: '10K plan', line: '10 weeks, 4 runs a week, for runners who can run 5K. Adds tempo and interval runs.' },
  { start: 'half', name: 'Half marathon plan', line: '12 weeks, 4 runs a week, for runners who can run 10K. Builds up to a long run of about 13 km (8 miles).' },
  { start: 'blank', name: 'Start from scratch', line: 'One empty week. You plan every day yourself.' },
];

export const UNITS = [
  { units: 'metric', name: 'Kilometres' },
  { units: 'imperial', name: 'Miles' },
];

/** "5.5 km" or "3.4 mi": one place, never rounded up, as the phone writes it. */
export function distanceText(metres, units) {
  const per = units === 'imperial' ? METRES_PER_MILE : 1000;
  const tenths = Math.floor((metres / per) * 10) / 10;
  return `${tenths.toFixed(tenths % 1 === 0 ? 0 : 1)} ${units === 'imperial' ? 'mi' : 'km'}`;
}

/** "1 min", "1½ min", "28½ min", "1 h 30 min". */
export function minutes(seconds) {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)}\u00a0min`;
  }
  const whole = Math.floor(seconds / 60);
  const half = seconds % 60 >= 30;
  return `${whole === 0 && half ? '' : String(whole)}${half ? '½' : ''}\u00a0min`;
}
export const seconds = (s) => (s < 60 ? `${String(s)} s` : s % 60 === 0 ? minutes(s) : `${String(Math.floor(s / 60))} min ${String(s % 60)} s`);

/** A run's whole length, or one repeat's. */
const goText = (go, units) => ('m' in go ? distanceText(go.m, units) : minutes(go.s));
export const repText = (each) => ('m' in each ? (each.m >= 1000 ? `${String(each.m / 1000)} km` : `${String(each.m)} m`) : seconds(each.s));

/** The distances offered: every half kilometre or half mile, each a whole 100 m (the phone's own list). */
export function distanceRows(units) {
  const step = units === 'imperial' ? METRES_PER_MILE / 2 : 500;
  const rows = [];
  for (let i = 2; i * step <= RUN_LONGEST_MOST_M + 100; i += 1) {
    const m = Math.ceil((i * step) / 100) * 100;
    if (m >= 1000 && m <= RUN_LONGEST_MOST_M && rows.at(-1) !== m) rows.push(m);
  }
  return rows;
}
/** 10 minutes to 4 hours, every 5 minutes. */
export const TIME_ROWS = Array.from({ length: 47 }, (_, i) => 600 + i * 300);
/** A repeat: the distances a track measures. */
export const REP_DISTANCE_ROWS = [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 1600, 2000, 3000, 5000];
export const REP_TIME_ROWS = [30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 900, 1200, 1800];
export const REST_ROWS = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
export const WARM_ROWS = [0, 300, 600, 900, 1200, 1500, 1800];
export const COUNT_ROWS = Array.from({ length: 30 }, (_, i) => i + 1);

const nearest = (rows, x) => rows.reduce((best, r) => (Math.abs(r - x) < Math.abs(best - x) ? r : best), rows[0]);

/** Couch to 5K's 27 runs: "Week 1 · Run 1". */
export const C25K_COUNT = 27;
export const c25kName = (index) => `Week ${String(Math.floor(index / C25K_RUNS_A_WEEK) + 1)} · Run ${String((index % C25K_RUNS_A_WEEK) + 1)}`;

/** A day changed to another kind: what it had (its note, a distance) is kept where the kind allows it. */
export function runAs(kind, before, units) {
  if (kind === 'rest') return { kind: 'rest' };
  const note = before !== null && before.kind !== 'rest' ? before.note : '';
  const effort = effortOfKind(kind);
  if (kind === 'walk_run') return { kind, index: before?.kind === 'walk_run' ? before.index : 0, effort, note };
  if (kind === 'easy' || kind === 'long') {
    const was = before !== null && (before.kind === 'easy' || before.kind === 'long') ? before.go : null;
    const go = was ?? { m: nearest(distanceRows(units), kind === 'long' ? 10_000 : 5_000) };
    return { kind, go, effort, note };
  }
  const was = before !== null && (before.kind === 'steady' || before.kind === 'fast') ? before : null;
  if (was !== null) return { ...was, kind, effort, note };
  return kind === 'steady'
    ? { kind, warmS: 600, reps: { count: 4, each: { m: 1000 }, restS: 60 }, coolS: 600, effort, note }
    : { kind, warmS: 600, reps: { count: 6, each: { m: 400 }, restS: 90 }, coolS: 600, effort, note };
}

const totalSeconds = (parts) => parts.reduce((t, p) => t + p.s, 0);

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

/** A day's name: "Easy run · 5 km", "Interval run · 6 × 400 m", "Walk and run · Week 1 · Run 1 · 28½ min". */
export function runTitle(day, units) {
  if (day === null) return 'Not planned yet';
  if (day.kind === 'rest') return 'Rest day';
  if (day.kind === 'walk_run') return `Walk and run · ${c25kName(day.index)} · ${minutes(totalSeconds(c25kParts(day.index)))}`;
  if (day.kind === 'easy' || day.kind === 'long') return `${kindName(day.kind)} · ${goText(day.go, units)}`;
  return `${kindName(day.kind)} · ${String(day.reps.count)} × ${repText(day.reps.each)}`;
}

/** How the run goes, in one line, where it has parts: the walks and runs, or the warm-up, repeats and cool-down. */
export function runParts(day) {
  if (day === null || day.kind === 'rest' || day.kind === 'easy' || day.kind === 'long') return null;
  if (day.kind === 'walk_run') return walkRunWords(c25kParts(day.index));
  const r = day.reps;
  const parts = [
    ...(day.warmS > 0 ? [`${minutes(day.warmS)} warm-up`] : []),
    `${String(r.count)} × ${repText(r.each)}${r.count > 1 && r.restS > 0 ? ` with ${seconds(r.restS)} recovery` : ''}`,
    ...(day.coolS > 0 ? [`${minutes(day.coolS)} cool-down`] : []),
  ];
  return parts.join(', ');
}

/** "3 runs", "1 run", "No runs yet". */
export const runsCount = (n) => (n === 0 ? 'No runs yet' : `${String(n)} ${n === 1 ? 'run' : 'runs'}`);
export const weeksCount = (n) => `${String(n)} ${n === 1 ? 'week' : 'weeks'}`;
export const isRunDay = (d) => d !== null && d.kind !== 'rest';

export const RUN_PLAN_WORDS = {
  none: 'No run plans yet. Write the runs for each week once, then give the plan to one person or to everyone.',
  startLabel: 'Start from',
  created: (name) => `${name} is ready. Change any day to make the plan your own.`,
  renamed: 'Name saved.',
  unitsSaved: (units) => (units === 'imperial' ? 'Distances are now in miles.' : 'Distances are now in kilometres.'),
  deleted: (name) => `${name} was deleted.`,
  daySaved: (day, week) => `Week ${String(week)}, ${day} saved.`,
  deleteAsk: (name) => `Delete ${name}?`,
  leaveAsk: 'Save your changes?',
  leaveWhy: (day) => `Your change to ${day} isn’t saved yet.`,
  weeksHeading: 'Weeks',
  start: (n) => say`Each member starts week 1 on the Monday after they get this plan. The plan ends after week ${String(n)}.`,
  copyWeek: (n) => `Duplicate week ${String(n)}`,
  blankWeek: 'Add an empty week',
  removeWeek: (n) => `Remove week ${String(n)}`,
  removeAsk: (n) => `Remove week ${String(n)}?`,
  removeWhy: (n, last) => (n === last ? 'Its runs are removed too.' : `Its runs are removed too, and weeks ${String(n + 1)} to ${String(last)} each move up one week.`),
  weekAdded: (n, from) => (from === null ? `Week ${String(n)} added. It is empty.` : `Week ${String(n)} added, a copy of week ${String(from)}.`),
  weekRemoved: (n) => `Week ${String(n)} removed.`,
  weeksMost: `A run plan can have up to ${String(GYM_RUN_PLAN_WEEKS_MOST)} weeks.`,
  tooLong: 'This run is more than 10% longer than any run in the 30 days before it in this plan. Big jumps like this raise the risk of injury.',
  notePlaceholder: 'What should they know? A route, a pace, how it should feel.',
  noteLabel: 'Coach’s note',
  noteCount: (n, most) => `${String(n)} of ${String(most)} characters`,
  addRun: 'Add run',
};

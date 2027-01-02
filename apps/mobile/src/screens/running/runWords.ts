// The words and numbers a run is shown with (ROADMAP Stage 5 item 37a), in the person's own units.
import { ranAfterDark, runNameAtHour, type Units } from "@app/shared";

export const METRES_PER_MILE = 1609.344;

const two = (n: number): string => String(n).padStart(2, "0");

/** "12:47" under an hour, "1:02:05" past it. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${String(h)}:${two(m)}:${two(s % 60)}` : `${String(m)}:${two(s % 60)}`;
}

const FEET_PER_METRE = 1 / 0.3048;

/** A climb's number in the person's units, as every screen writes it (the run's page, a share card, 39a): metres, or
 *  feet for a person who runs in miles. */
export const climbNumber = (m: number, units: Units): number => (units === "imperial" ? Math.round(m * FEET_PER_METRE) : m);

export const unitWord = (units: Units): string => (units === "imperial" ? "mi" : "km");
export const paceWord = (units: Units): string => (units === "imperial" ? "/mi" : "/km");
const metresPer = (units: Units): number => (units === "imperial" ? METRES_PER_MILE : 1000);

/** "5.12": two places, never rounded up past what was run. A billionth of a hundredth is allowed for the computer's own
 *  arithmetic: 290 m is 28.999999999999996 hundredths of a kilometre to it, and reads 0.29, never 0.28 (37q-ii-a). */
export function distance(metres: number, units: Units): string {
  const hundredths = Math.floor((Math.max(0, metres) / metresPer(units)) * 100 + 1e-9);
  return (hundredths / 100).toFixed(2);
}

/** "5:36" a kilometre or a mile; "--:--" with no distance or a pace nobody walks (over an hour a unit). */
export function pace(seconds: number, metres: number, units: Units): string {
  if (metres <= 0 || seconds <= 0) return "--:--";
  const each = Math.round((seconds / metres) * metresPer(units));
  if (each >= 3600) return "--:--";
  return `${String(Math.floor(each / 60))}:${two(each % 60)}`;
}

/** A split's label: "1", "2", … for a whole one, its own distance for the last part ("0.12"). */
export function splitLabel(index: number, metres: number, units: Units): string {
  const whole = metresPer(units);
  return Math.abs(metres - whole) < 1 ? String(index + 1) : distance(metres, units);
}

/** The best split: the fastest whole kilometre (mile), as `splitLabel` names one; never the last part, however fast a
 *  sprint over its few metres was (the second running hunt, E4). -1 with no whole one. */
export function bestSplitOf(splits: readonly { m: number; s: number }[], units: Units): number {
  const whole = metresPer(units);
  let best = -1;
  let fastest = 0;
  splits.forEach((split, i) => {
    if (Math.abs(split.m - whole) < 1 && split.s > 0 && split.m / split.s > fastest) {
      best = i;
      fastest = split.m / split.s;
    }
  });
  return best;
}

/** "Morning Run", by the hour the run began, in the phone's own time. */
export function runName(startedAt: Date): string {
  return runNameAtHour(startedAt.getHours());
}

/** The painting over a run's own page (63h; Kd, 2026-12-29: "this pic should only be shown when night evening"): nightfall for a run
 *  begun in the evening or at night, whenever and wherever the page is opened; the morning one for any other. `name`: the run's as
 *  saved, which says its hour where it was run even when the phone is now in another time zone (round one, H1). */
export function runPicture(startedAt: Date, name = ""): "greekrun" | "greeknight" {
  return ranAfterDark(name, startedAt.getHours()) ? "greeknight" : "greekrun";
}

/** The line under a run with a stretch left out (a car, a bus, a train). */
export function leftOutLine(metres: number, units: Units): string {
  return `${distance(metres, units)} ${unitWord(units)} isn't counted: it was faster than anyone has ever run.`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "Tue 4 Nov · 7:12 am", in the phone's own time. */
export function runWhen(at: Date): string {
  const h = at.getHours();
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${DAYS[at.getDay()] ?? ""} ${String(at.getDate())} ${MONTHS[at.getMonth()] ?? ""} · ${String(hour)}:${two(at.getMinutes())} ${h < 12 ? "am" : "pm"}`;
}

/** A run kept on the phone, told apart from another of the same name (the second running hunt, E2): "Sat 28 Nov ·
 *  7:12 am · 5.02 km"; "Indoor" for a run with no route; the day and time alone while its distance is worked out. */
export function keptRunWhen(startedAt: Date, metres: number | null, indoor: boolean, units: Units): string {
  const when = runWhen(startedAt);
  if (indoor) return `${when} · Indoor`;
  return metres === null ? when : `${when} · ${distance(metres, units)} ${unitWord(units)}`;
}

/** How a run felt, 1 to 10: the scale's two ends, as Strava's Perceived Exertion names them. */
export const EFFORT_ENDS = ["Easy", "Max effort"] as const;

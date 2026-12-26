// What a member may do wrong in a set, drawn onto real proper sets (spec Part 2 §13.10.5, the proof's third and fourth steps;
// ROADMAP 65i-a): Kd's videos hold up to five reps, every one of them good, so a rep that is too shallow, too fast or unsteady
// is made from the person's own pictures. Each touches the reps it is given and leaves every other as it was filmed.
import type { Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MovementMatcher, type RepResult } from "../src/index.js";
import type { Video } from "./bodyCheck.js";
import { runOf } from "./measureCheck.js";
import { LEAD_IN, withLeadIn } from "./movementCheck.js";

/** A rep's times in the video's own clock, ms. */
interface When {
  readonly start: number;
  readonly end: number;
}
export const whenOf = (r: RepResult): When => ({ start: r.start - LEAD_IN, end: r.end - LEAD_IN });

/** How far through a rep the engine reads the body in each of the video's own pictures (`MatchFrame.progress`), in their order. */
function progressOf(movement: Movement, video: Video): (number | null)[] {
  const { steady, measured } = runOf(withLeadIn({ ...video, frames: [...video.frames] }));
  const matcher = new MovementMatcher(movement, MATCH_LIMITS);
  const all = steady.map((body, i) => {
    const m = measured[i];
    return m === undefined ? null : matcher.next(body, m).progress;
  });
  // As many pictures are held before the video as after it (`withLeadIn`).
  const held = (all.length - video.frames.length) / 2;
  return all.slice(held, held + video.frames.length);
}

/** Each of these reps made to go only `share` as far: the person stops there, waits as long as they were further out, and comes back. */
export function shallower(movement: Movement, video: Video, reps: readonly RepResult[], share: number): Video {
  const progress = progressOf(movement, video);
  const frames = [...video.frames];
  for (const rep of reps) {
    const { start, end } = whenOf(rep);
    const inRep = video.frames.map((f, k) => (f.t >= start && f.t <= end ? (progress[k] ?? 0) : 0));
    const deepest = Math.max(...inRep);
    const past = inRep.flatMap((p, k) => (p > share * deepest ? [k] : []));
    const [first, last] = [past[0], past[past.length - 1]];
    if (first === undefined || last === undefined) continue;
    const stop = video.frames[first - 1] ?? video.frames[first];
    if (stop !== undefined) for (let k = first; k <= last; k++) frames[k] = { ...stop, t: video.frames[k]?.t ?? stop.t };
  }
  return { ...video, frames };
}

/** Each of these reps made to stop `share` of its own depth short of the top on its way back (65k: arms not straightened between two
 *  curls, a squat not stood up). The person goes out again from there: after as long as they had been above it, or, with `quick`, after
 *  that many ms, everything later coming sooner, as somebody hurrying does. `all`: every rep judged in the set, whose furthest points say
 *  where each way back ends. */
export function shortOfTheTop(movement: Movement, video: Video, reps: readonly RepResult[], share: number, all: readonly RepResult[], quick: number | null = null): Video {
  const progress = progressOf(movement, video);
  const step = (video.frames[1]?.t ?? 0) - (video.frames[0]?.t ?? 0);
  const bottoms = all.flatMap((r) => (r.bottom === null ? [] : [r.bottom - LEAD_IN])).sort((a, b) => a - b);
  const frames = [...video.frames];
  const gone = new Set<number>();
  for (const rep of reps) {
    if (rep.bottom === null) continue;
    const { start, end } = whenOf(rep);
    const from = rep.bottom - LEAD_IN;
    const until = bottoms.find((b) => b > from) ?? Number.POSITIVE_INFINITY;
    const deepest = Math.max(...video.frames.map((f, k) => (f.t >= start && f.t <= end ? (progress[k] ?? 0) : 0)));
    const above = video.frames.flatMap((f, k) => (f.t > from && f.t < until && (progress[k] ?? 0) < share * deepest ? [k] : []));
    const [first, last] = [above[0], above[above.length - 1]];
    const stop = first === undefined ? undefined : video.frames[first - 1];
    if (first === undefined || last === undefined || stop === undefined) continue;
    for (let k = first; k <= last; k++) {
      frames[k] = { ...stop, t: video.frames[k]?.t ?? stop.t };
      if (quick !== null && k >= first + Math.max(1, Math.round(quick / step))) gone.add(k);
    }
  }
  if (quick === null) return { ...video, frames };
  const t0 = video.frames[0]?.t ?? 0;
  return { ...video, frames: frames.filter((_, k) => !gone.has(k)).map((f, k) => ({ ...f, t: Math.round((t0 + k * step) * 10) / 10 })) };
}

/** Each of these reps held at its furthest for `ms` more, the rest of the set coming later: the bar rested on the floor between two
 *  deadlifts, a squat paused at its bottom. */
export function held(video: Video, reps: readonly RepResult[], ms: number): Video {
  const step = (video.frames[1]?.t ?? 0) - (video.frames[0]?.t ?? 0);
  const more = Math.round(ms / step);
  const at = new Set(
    reps.flatMap((r) => {
      const bottom = (r.bottom ?? Number.NaN) - LEAD_IN;
      const k = video.frames.findIndex((f) => f.t >= bottom - step / 2);
      return k < 0 ? [] : [k];
    }),
  );
  const list = video.frames.flatMap((f, k) => (at.has(k) ? Array.from({ length: more + 1 }, () => f) : [f]));
  const t0 = video.frames[0]?.t ?? 0;
  return { ...video, frames: list.map((f, k) => ({ ...f, t: Math.round((t0 + k * step) * 10) / 10 })) };
}

/** The rep done `times` as fast: that many fewer of its pictures, as a phone sees a faster rep, and everything after it sooner. */
export function faster(video: Video, rep: RepResult, times: number): Video {
  const { start, end } = whenOf(rep);
  const step = (video.frames[1]?.t ?? 0) - (video.frames[0]?.t ?? 0);
  const inside = video.frames.filter((f) => f.t >= start && f.t <= end);
  const kept = Array.from({ length: Math.round(inside.length / times) }, (_, k) => inside[Math.min(inside.length - 1, Math.round(k * times))]).filter((f) => f !== undefined);
  const list = [...video.frames.filter((f) => f.t < start), ...kept, ...video.frames.filter((f) => f.t > end)];
  const t0 = video.frames[0]?.t ?? 0;
  return { ...video, frames: list.map((f, k) => ({ ...f, t: Math.round((t0 + k * step) * 10) / 10 })) };
}

/** The whole video done over and over, `times` in all, the person standing a second before and after each: a long set made of
 *  their own reps. */
export function over(video: Video, times: number): Video {
  const one = withLeadIn(video).frames;
  const step = (one[1]?.t ?? 0) - (one[0]?.t ?? 0);
  const t0 = one[0]?.t ?? 0;
  const frames = Array.from({ length: times }, () => one).flat();
  return { ...video, label: `${video.label}, ${String(times)} times over`, frames: frames.map((f, k) => ({ ...f, t: Math.round((t0 + k * step) * 10) / 10 })) };
}

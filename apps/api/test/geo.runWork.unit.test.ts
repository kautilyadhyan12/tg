// A run's maths on the server (the two extra passes over running, security H1): one account's ten climbs at once held
// every other request for over a second. Now the maths is worked out a slice at a time with others answered between,
// at most two runs at once for the whole server, and past a wait the run is answered busy, never held for ever.
import { performance } from "node:perf_hooks";
import { setImmediate as nextTurn } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { RUN_MAX_PAUSES, RUN_MAX_POINTS, indoorSums, indoorSumsInSlices, runSums, runSumsInSlices, stepBasisOf, type RunPoint } from "@app/shared";
import { RUN_WORK_AT_ONCE, RunWorkBusyError, createRunWork } from "../src/modules/geo/runWork.js";

const H12 = 12 * 3_600_000;
/** The biggest run a phone may send: 43,200 points over 12 hours, 2,000 pauses and 2,000 still stretches. */
function biggest(): { points: RunPoint[]; pauses: [number, number][]; still: [number, number][] } {
  const points: RunPoint[] = [];
  let lat = 40.7;
  let lng = -74;
  for (let i = 0; i < RUN_MAX_POINTS; i++) {
    lat += 0.00002 * Math.sin(i / 300);
    lng += 0.00002 * Math.cos(i / 500);
    points.push([Math.round((i * H12) / RUN_MAX_POINTS), lat, lng, 5 + (i % 7)]);
  }
  const step = Math.floor(H12 / RUN_MAX_PAUSES);
  const pauses: [number, number][] = [];
  const still: [number, number][] = [];
  for (let i = 0; i < RUN_MAX_PAUSES; i++) {
    pauses.push([i * step + 1000, i * step + 3000]);
    still.push([i * step + 5000, i * step + 7000]);
  }
  return { points, pauses, still };
}

/** A piece of work that goes on, a step at a time, until it is let go. */
function heldWork(): { work: () => Generator<void, string>; letGo: () => void; started: () => boolean } {
  let free = false;
  let began = false;
  return {
    work: function* () {
      began = true;
      while (!free) yield;
      return "done";
    },
    letGo: () => {
      free = true;
    },
    started: () => began,
  };
}

describe("the server's turns for a run's maths", () => {
  it("the biggest run's numbers are the same as worked out in one go, outdoors and indoors", async () => {
    const run = biggest();
    const work = createRunWork();
    expect(await work.run(() => runSumsInSlices(run.points, run.pauses, H12, 70, run.still))).toEqual(runSums(run.points, run.pauses, H12, 70, run.still));
    const counts: [number, number][] = run.points.map(([at], i) => [at, i * 3]);
    const basis = stepBasisOf(175, []);
    expect(await work.run(() => indoorSumsInSlices(counts, run.pauses, H12, 70, basis, null))).toEqual(indoorSums(counts, run.pauses, H12, 70, basis, null));
  });

  it("while the biggest run is worked out, other requests are answered: no stall near the time it takes in one go", async () => {
    const run = biggest();
    runSums(run.points, run.pauses, H12, 70, run.still);
    const t0 = performance.now();
    runSums(run.points, run.pauses, H12, 70, run.still);
    const inOneGo = performance.now() - t0;
    // A request of somebody else's, a turn of the loop at a time: the longest it waits is the longest stall.
    const others = { stop: false };
    let longest = 0;
    let turns = 0;
    const answering = (async () => {
      let last = performance.now();
      while (!others.stop) {
        await nextTurn();
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
        turns++;
      }
    })();
    await createRunWork().run(() => runSumsInSlices(run.points, run.pauses, H12, 70, run.still));
    others.stop = true;
    await answering;
    expect(turns).toBeGreaterThan(5);
    expect(longest).toBeLessThan(inOneGo / 3);
  });

  it(`at most ${String(RUN_WORK_AT_ONCE)} at once; the next waits its turn and starts as soon as one ends`, async () => {
    const work = createRunWork({ waitMs: 5000 });
    const a = heldWork();
    const b = heldWork();
    const c = heldWork();
    const runs = [work.run(a.work), work.run(b.work), work.run(c.work)];
    for (let i = 0; i < 20; i++) await nextTurn();
    expect([a.started(), b.started(), c.started()]).toEqual([true, true, false]);
    a.letGo();
    expect(await runs[0]).toBe("done");
    for (let i = 0; i < 20; i++) await nextTurn();
    expect(c.started()).toBe(true);
    b.letGo();
    c.letGo();
    expect(await Promise.all(runs)).toEqual(["done", "done", "done"]);
  });

  it("past the wait, a run is answered busy, and the turns are all there afterwards", async () => {
    const work = createRunWork({ waitMs: 30 });
    const a = heldWork();
    const b = heldWork();
    const first = [work.run(a.work), work.run(b.work)];
    await expect(work.run(heldWork().work)).rejects.toBeInstanceOf(RunWorkBusyError);
    a.letGo();
    b.letGo();
    await Promise.all(first);
    // Two at once again, at once: the run that gave up holds no turn.
    const c = heldWork();
    const d = heldWork();
    const again = [work.run(c.work), work.run(d.work)];
    for (let i = 0; i < 20; i++) await nextTurn();
    expect([c.started(), d.started()]).toEqual([true, true]);
    c.letGo();
    d.letGo();
    await Promise.all(again);
  });

  it("maths that fails gives its turn back", async () => {
    const work = createRunWork({ atOnce: 1, waitMs: 1000 });
    const broken = function* (): Generator<void, number> {
      yield;
      throw new Error("broken run");
    };
    await expect(work.run(broken)).rejects.toThrow("broken run");
    expect(await work.run(function* () {
      yield;
      return 7;
    })).toBe(7);
  });
});

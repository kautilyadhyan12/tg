// A run's maths on the server (the two extra passes over running, security H1): one account's ten climbs at once held
// every other request for over a second. Now a request that sends a run takes one of the server's turns before its body
// is read, at most two at once for the whole server, past a wait it is answered busy, never held for ever, and its maths
// is worked out a slice at a time with others answered between.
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

/** A few turns of the loop: whatever was handed a turn has it by then. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await nextTurn();
};

describe("the server's turns for a request that sends a run", () => {
  it(`one run at a time for the whole server (${String(RUN_WORK_AT_ONCE)}): the next waits, handed the turn as it is given back`, async () => {
    expect(RUN_WORK_AT_ONCE).toBe(1);
    const work = createRunWork({ waitMs: 5000 });
    const got: string[] = [];
    const a = await work.turn();
    const b = work.turn().then((back) => {
      got.push("b");
      return back;
    });
    await settle();
    expect(got).toEqual([]);
    a();
    (await b)();
    expect(got).toEqual(["b"]);
  });

  it("with two at once, the third waits and is handed its turn as soon as one is given back", async () => {
    const work = createRunWork({ atOnce: 2, waitMs: 5000 });
    const got: string[] = [];
    const a = await work.turn();
    const b = await work.turn();
    const c = work.turn().then((back) => {
      got.push("c");
      return back;
    });
    await settle();
    expect(got).toEqual([]);
    a();
    const backC = await c;
    expect(got).toEqual(["c"]);
    b();
    backC();
    // All three given back: two at once again, at once.
    const [d, e] = await Promise.all([work.turn(), work.turn()]);
    d();
    e();
  });

  it("past the wait, busy; the one that gave up holds no turn, and a turn given back twice counts once", async () => {
    const work = createRunWork({ atOnce: 2, waitMs: 30 });
    const a = await work.turn();
    const b = await work.turn();
    await expect(work.turn()).rejects.toBeInstanceOf(RunWorkBusyError);
    a();
    a();
    const c = await work.turn();
    // Two held (b and c): a third waits, and is busy, as before.
    await expect(work.turn()).rejects.toBeInstanceOf(RunWorkBusyError);
    b();
    c();
  });

  it("a turn never given back (a request lost on its way) is given back by the clock", async () => {
    const work = createRunWork({ atOnce: 1, waitMs: 500, turnMostMs: 40 });
    await work.turn();
    const next = await work.turn();
    next();
  });
});

describe("a run's maths a slice at a time", () => {
  it("the biggest run's numbers are the same as worked out in one go, outdoors and indoors", async () => {
    const run = biggest();
    const work = createRunWork();
    expect(await work.slices(() => runSumsInSlices(run.points, run.pauses, H12, 70, run.still))).toEqual(runSums(run.points, run.pauses, H12, 70, run.still));
    const counts: [number, number][] = run.points.map(([at], i) => [at, i * 3]);
    const basis = stepBasisOf(175, []);
    expect(await work.slices(() => indoorSumsInSlices(counts, run.pauses, H12, 70, basis, null))).toEqual(indoorSums(counts, run.pauses, H12, 70, basis, null));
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
    await createRunWork().slices(() => runSumsInSlices(run.points, run.pauses, H12, 70, run.still));
    others.stop = true;
    await answering;
    expect(turns).toBeGreaterThan(5);
    expect(longest).toBeLessThan(inOneGo / 3);
  });

  it("maths that fails says so, and holds nothing", async () => {
    const work = createRunWork();
    const broken = function* (): Generator<void, number> {
      yield;
      throw new Error("broken run");
    };
    await expect(work.slices(broken)).rejects.toThrow("broken run");
  });
});

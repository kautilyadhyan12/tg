// A run's maths on the server (ROADMAP Stage 5 item 37; the two extra passes over running, security H1). A day's run
// took the server 100 to 170 ms to work out on the laptop, and done in one go nobody else was answered meanwhile: one
// account's ten climbs at once held every other request for over a second. So a request that sends a run takes the
// server's turn once its body has arrived, before the body is counted and read (ten bodies of a day's points read at once
// were a stall of their own), its maths is worked out a slice at a time with other requests answered between the slices,
// and the turn is given back as soon as the maths is done, before any wait for the height map or the database. The whole
// server works out RUN_WORK_AT_ONCE run at a time: the next waits its turn, and past RUN_WORK_WAIT_MS it is answered
// busy (429), and the phone sends it again later, as for any limit.
import { performance } from "node:perf_hooks";
import { setImmediate as nextTurn } from "node:timers/promises";
import { GeoError } from "./errors.js";

/** Runs read and worked out at once, for the whole server: one, so the longest anybody else waits is one body's reading
 *  or one slice of maths. Measured on the laptop, a turn holds about 30 ms of reading and 100 to 170 ms of maths at most. */
export const RUN_WORK_AT_ONCE = 1;
/** How long a request waits for its turn before it is answered busy. */
export const RUN_WORK_WAIT_MS = 10_000;
/** The longest the maths goes on before other requests are answered: about one of its own slices more. */
export const RUN_WORK_SLICE_MS = 8;
/** A turn not given back by then is given back all the same: a request lost on its way never holds one for good. */
export const RUN_TURN_MOST_MS = 60_000;

/** No turn came in time: the server is working out other people's runs. Answered 429 by the app's error handler, and the
 *  phone sends the run again later. */
export class RunWorkBusyError extends GeoError {
  constructor() {
    super(429, "busy", "Too many runs are being saved right now. Try again in a moment.");
    this.name = "RunWorkBusyError";
  }
}

export interface RunWork {
  /** The server's turn, for one run's reading and maths. The function gives it back, once, however often it is called.
   *  Throws RunWorkBusyError when no turn came in time. */
  turn(): Promise<() => void>;
  /** `work` worked out a slice at a time, other requests answered between the slices. */
  slices<T>(work: () => Generator<void, T>): Promise<T>;
}

export function createRunWork(opts: { atOnce?: number; waitMs?: number; sliceMs?: number; turnMostMs?: number; clock?: () => number } = {}): RunWork {
  const atOnce = opts.atOnce ?? RUN_WORK_AT_ONCE;
  const waitMs = opts.waitMs ?? RUN_WORK_WAIT_MS;
  const sliceMs = opts.sliceMs ?? RUN_WORK_SLICE_MS;
  const turnMostMs = opts.turnMostMs ?? RUN_TURN_MOST_MS;
  const clock = opts.clock ?? (() => performance.now());
  let busy = 0;
  /** Those waiting, first come first served; each is handed its turn by the one that ends. */
  const waiting: (() => void)[] = [];

  /** The turn handed straight to the next one waiting, or given back. */
  const done = (): void => {
    const next = waiting.shift();
    if (next === undefined) busy--;
    else next();
  };
  /** A turn held: given back once, by the request or by the clock. */
  const held = (): (() => void) => {
    let back = false;
    const giveBack = (): void => {
      if (back) return;
      back = true;
      clearTimeout(timer);
      done();
    };
    const timer = setTimeout(giveBack, turnMostMs);
    timer.unref();
    return giveBack;
  };

  return {
    turn() {
      if (busy < atOnce) {
        busy++;
        return Promise.resolve(held());
      }
      return new Promise((resolve, reject) => {
        const go = (): void => {
          clearTimeout(timer);
          resolve(held());
        };
        const timer = setTimeout(() => {
          const at = waiting.indexOf(go);
          if (at >= 0) waiting.splice(at, 1);
          reject(new RunWorkBusyError());
        }, waitMs);
        waiting.push(go);
      });
    },
    async slices(make) {
      const work = make();
      let from = clock();
      for (;;) {
        const step = work.next();
        if (step.done === true) return step.value;
        if (clock() - from >= sliceMs) {
          await nextTurn();
          from = clock();
        }
      }
    },
  };
}

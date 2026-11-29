// A run's maths on the server (ROADMAP Stage 5 item 37; the two extra passes over running, security H1). A day's run
// took the server 100 to 170 ms to work out on the laptop, and done in one go nobody else was answered meanwhile: one
// account's ten climbs at once held every other request for over a second. So the maths is worked out a slice at a
// time, other requests answered between the slices, and the whole server works out at most RUN_WORK_AT_ONCE runs at
// once: past them a run waits its turn, and past RUN_WORK_WAIT_MS it is answered busy (429), and the phone sends it
// again later, as it does for any limit.
import { performance } from "node:perf_hooks";
import { setImmediate as nextTurn } from "node:timers/promises";

/** Runs worked out at once, for the whole server. */
export const RUN_WORK_AT_ONCE = 2;
/** How long a run waits for its turn before it is answered busy. */
export const RUN_WORK_WAIT_MS = 10_000;
/** The longest the maths goes on before other requests are answered: about one of its own slices more. */
export const RUN_WORK_SLICE_MS = 8;

/** No turn came in time: the server is working out other people's runs. */
export class RunWorkBusyError extends Error {
  constructor() {
    super("the server is working out other runs");
    this.name = "RunWorkBusyError";
  }
}

export interface RunWork {
  /** `work` worked out a slice at a time in one of the server's turns. Throws RunWorkBusyError when no turn came in time. */
  run<T>(work: () => Generator<void, T>): Promise<T>;
}

export function createRunWork(opts: { atOnce?: number; waitMs?: number; sliceMs?: number; clock?: () => number } = {}): RunWork {
  const atOnce = opts.atOnce ?? RUN_WORK_AT_ONCE;
  const waitMs = opts.waitMs ?? RUN_WORK_WAIT_MS;
  const sliceMs = opts.sliceMs ?? RUN_WORK_SLICE_MS;
  const clock = opts.clock ?? (() => performance.now());
  let busy = 0;
  /** Those waiting, first come first served; each is handed its turn by the one that ends. */
  const waiting: (() => void)[] = [];

  const turn = (): Promise<void> => {
    if (busy < atOnce) {
      busy++;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const go = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        const at = waiting.indexOf(go);
        if (at >= 0) waiting.splice(at, 1);
        reject(new RunWorkBusyError());
      }, waitMs);
      waiting.push(go);
    });
  };
  /** The turn handed straight to the next one waiting, or given back. */
  const done = (): void => {
    const next = waiting.shift();
    if (next === undefined) busy--;
    else next();
  };

  return {
    async run(make) {
      await turn();
      try {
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
      } finally {
        done();
      }
    },
  };
}

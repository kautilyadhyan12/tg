// One row of the every-minute Square work that fails no longer stops the rows after it (M10). The minute hands each
// step a guard: a row that fails is logged once without the row's contents, left to its lease and taken again once
// that runs out, and the step goes on; the minute then counts the step as failed, keeping what it did.
import type { PaymentsLog } from "./service.js";

/** What is logged of a failure: its name and message, never a row's contents. */
export function failureFields(err: unknown): { errName: string; errMessage: string } {
  return err instanceof Error ? { errName: err.name, errMessage: err.message } : { errName: typeof err, errMessage: "" };
}

export interface RowGuard {
  /** A row's handling failed. `ids`: which row, by its ids alone. */
  failed(err: unknown, ids: Readonly<Record<string, string>>): void;
}

/** No guard: a row that fails throws at once, as before M10. A press's own rows (Disconnect, Remove card and the rest
 *  send theirs straight away) and a step called on its own use it. */
export const AT_ONCE: RowGuard = {
  failed: (err) => {
    throw err;
  },
};

export interface StepRows extends RowGuard {
  /** How many rows failed. */
  count(): number;
  /** The first row's failure, when one failed. */
  first(): unknown;
}

/** The guard of one step of the minute: each failure logged, and counted. */
export function rowGuard(log: PaymentsLog, step: string): StepRows {
  let count = 0;
  let first: unknown = null;
  return {
    failed(err, ids) {
      if (count === 0) first = err;
      count += 1;
      log.error({ event: "square.work_row_failed", step, ...ids, ...failureFields(err) }, "a row of the every-minute Square work failed");
    },
    count: () => count,
    first: () => first,
  };
}

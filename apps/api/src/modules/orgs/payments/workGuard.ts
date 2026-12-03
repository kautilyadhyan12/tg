// One row of the every-minute Square work that fails no longer stops the rows after it (M10). The row is left to
// its lease and taken again once that runs out, the failure is logged once without the row's contents, and the
// step ends by throwing, so the minute is still marked failed and reported.
import type { PaymentsLog } from "./service.js";

/** What is logged of a failure: its name and message, never a row's contents. */
export function failureFields(err: unknown): { errName: string; errMessage: string } {
  return err instanceof Error ? { errName: err.name, errMessage: err.message } : { errName: typeof err, errMessage: "" };
}

/** Thrown at the end of a step some of whose rows failed, once it has done every other row. */
export class RowsFailed extends Error {
  readonly step: string;
  readonly count: number;
  constructor(step: string, count: number, cause: unknown) {
    super(`${String(count)} ${count === 1 ? "row" : "rows"} of ${step} failed`, { cause });
    this.name = "RowsFailed";
    this.step = step;
    this.count = count;
  }
}

export interface RowGuard {
  /** A row's handling failed: logged, and the step goes on to its next row. `ids`: which row, by its ids alone. */
  failed(err: unknown, ids: Readonly<Record<string, string>>): void;
  /** At the step's end: throws when any of its rows failed. */
  done(): void;
}

export function rowGuard(log: PaymentsLog, step: string): RowGuard {
  let count = 0;
  let first: unknown = null;
  return {
    failed(err, ids) {
      if (count === 0) first = err;
      count += 1;
      log.error({ event: "square.work_row_failed", step, ...ids, ...failureFields(err) }, "a row of the every-minute Square work failed");
    },
    done() {
      if (count > 0) throw new RowsFailed(step, count, first);
    },
  };
}

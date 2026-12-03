// M10: one step of the every-minute Square work, handed the minute's guard, with Square's first call breaking as a
// fault of ours would. The row after the broken one must still be handled: Square is asked again after the break.
import type { SquareApi } from "../src/modules/orgs/payments/square.js";
import type { SquareSettings } from "../src/modules/orgs/payments/settings.js";
import { rowGuard, type StepRows } from "../src/modules/orgs/payments/workGuard.js";

export const BROKEN_ROW = "the test's broken row";

/** Square whose first call breaks; `after` counts the calls made after that one. */
export function breaksOnce(api: SquareApi): { api: SquareApi; after: () => number } {
  let calls = 0;
  const wrapped = new Proxy(api, {
    get(target, key, receiver): unknown {
      const real: unknown = Reflect.get(target, key, receiver);
      if (typeof real !== "function") return real;
      return (...args: unknown[]): unknown => {
        calls += 1;
        if (calls === 1) return Promise.reject(new Error(BROKEN_ROW));
        return Reflect.apply(real, target, args);
      };
    },
  });
  return { api: wrapped, after: () => Math.max(0, calls - 1) };
}

/** A step's guard, with what it logged kept. */
export function keptGuard(step: string): { guard: StepRows; errors: object[] } {
  const errors: object[] = [];
  const guard = rowGuard(
    {
      info: () => undefined,
      warn: () => undefined,
      error: (o) => {
        errors.push(o);
      },
    },
    step,
  );
  return { guard, errors };
}

/** The test's Square settings, which its config always sets. */
export function ready(settings: SquareSettings | null): SquareSettings {
  if (settings === null) throw new Error("the test's config sets no Square");
  return settings;
}

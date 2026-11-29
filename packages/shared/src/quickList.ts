// A run's long lists (its points, pauses, still stretches, heart rates and step counts) read quickly: each item is
// checked by a plain test that says exactly what its zod tuple says, and only an item that fails is read by zod, for
// its exact fault. Zod alone took the server 80 ms to read a day's run, all of it in one go with nobody else answered
// (the two extra passes over running, 2026-11-29, security H1); the answer and every fault's path and code are the same.
import { z } from "zod";

/** `item` for each of at most `most` items (past it, `tooMany` before one item is read), tried first with `isItem`,
 *  which must accept exactly what `item` accepts. */
export function quickList<T>(item: z.ZodType<T>, isItem: (value: unknown) => value is T, most: number, tooMany: string) {
  return z
    .custom<unknown[]>((value) => !Array.isArray(value) || value.length <= most, { message: tooMany })
    .transform((value, ctx): T[] => {
      if (!Array.isArray(value)) {
        ctx.addIssue({ code: "invalid_type", expected: "array", input: value });
        return z.NEVER;
      }
      const out: T[] = [];
      for (let i = 0; i < value.length; i++) {
        const one: unknown = value[i];
        if (isItem(one)) {
          out.push(one);
          continue;
        }
        const exact = item.safeParse(one);
        if (exact.success) {
          out.push(exact.data);
          continue;
        }
        for (const issue of exact.error.issues) ctx.addIssue({ ...issue, path: [i, ...issue.path] });
        return z.NEVER;
      }
      return out;
    });
}

/** A whole number from `least` to `most`, as `z.number().int().min(least).max(most)` reads one. */
export const isWholeIn = (value: unknown, least: number, most: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;

/** A number from `least` to `most`, as `z.number().min(least).max(most)` reads one. */
export const isNumberIn = (value: unknown, least: number, most: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;

/** A list of exactly two whole numbers, each inside its own range. */
export const isWholePair = (value: unknown, first: readonly [number, number], second: readonly [number, number]): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && isWholeIn(value[0], first[0], first[1]) && isWholeIn(value[1], second[0], second[1]);

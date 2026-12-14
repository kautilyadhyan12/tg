// Weight from a smart scale, through Google Health Connect (ROADMAP Stage 5 item 40c; Kd, 2026-12-04). The scale's own
// app (Withings, Renpho, Eufy, Fitbit, Samsung Health, ...) saves each weighing in Health Connect; the phone reads the last
// 30 days whenever KWAZO opens and sends the weighings it has not sent yet. Each is kept in the person's body history as a
// weigh-in of its own, beside the ones they log in KWAZO, with the name of the app it came from; the newest weight is the
// person's weight, wherever it came from.
//
// One weighing is kept once. Two apps can both save the same weighing in Health Connect (a scale's app and an app that
// copies it), and a person may log in KWAZO what the scale has just shown: a weighing from an app that is the same as one
// the person already has (`sameWeighing`) is not kept again. A weighing the person removed from Body never comes back,
// from that app or from any other.
import { z } from "zod";
import { appIdSchema } from "./appRuns.js";

/** The weights a weighing may be, in kilograms: the same range Body's Log takes. Outside it the reading is not the
 *  person's (a bag, a pet, a child, a scale stepped on by mistake) and is never brought in. */
export const WEIGH_IN_KG_LEAST = 20;
export const WEIGH_IN_KG_MOST = 400;
/** How far back the phone reads: Health Connect lets an app read 30 days back from when it was first allowed. */
export const WEIGH_INS_BACK_DAYS = 30;
/** The most weighings one request carries; the phone sends more in turn. */
export const WEIGH_INS_SEND_MOST = 100;
/** The most weighings one read of Health Connect hands over: several a day for 30 days, with room. */
export const WEIGH_INS_READ_MOST = 2000;

/** Two weighings this close in time, and in weight, are one weighing told twice. A person stepping on the scale again a
 *  minute later reads within a few hundred grams; somebody else, or the same person days apart, is never this close in
 *  both. */
export const SAME_WEIGHING_MS = 10 * 60_000;
export const SAME_WEIGHING_KG = 0.2;

/** A weight to the hundredth of a kilogram, as it is kept, in whole hundredths: compared without a float's error. */
export const hundredths = (kg: number): number => Math.round(kg * 100);

/** Whether two weighings are one weighing told twice: within SAME_WEIGHING_MS of each other and SAME_WEIGHING_KG of
 *  each other's weight, both edges included. */
export function sameWeighing(a: { atMs: number; kg: number }, b: { atMs: number; kg: number }): boolean {
  return Math.abs(a.atMs - b.atMs) <= SAME_WEIGHING_MS && Math.abs(hundredths(a.kg) - hundredths(b.kg)) <= hundredths(SAME_WEIGHING_KG);
}

/** Whether a weight read from another app may be the person's: within the range Body's Log takes. */
export const weighInInRange = (kg: number): boolean => Number.isFinite(kg) && hundredths(kg) >= hundredths(WEIGH_IN_KG_LEAST) && hundredths(kg) <= hundredths(WEIGH_IN_KG_MOST);

// ── What the phone sends ─────────────────────────────────────────────────────────────────────────

/** One weighing from another app. `id`: made by the phone from the person and Health Connect's (or Apple Health's) own id,
 *  so the same weighing sent again, from this phone or another, is one entry. `app`: the Android package or the iPhone
 *  app's bundle id that saved it (41f-ii, `appIdSchema`); `appName`: its name as the phone showed it, said as "From
 *  Renpho" under the weigh-in. */
export const weighInFromAppSchema = z
  .object({
    id: z.uuid().toLowerCase(),
    measuredAt: z.iso.datetime(),
    weightKg: z.number().positive().lt(1000),
    app: appIdSchema,
    // No NUL: the database's text refuses it.
    appName: z.string().trim().min(1).max(60).regex(/^[^\u0000]*$/),
  })
  .strict();
export type WeighInFromApp = z.infer<typeof weighInFromAppSchema>;

export const weighInsFromAppRequestSchema = z
  .object({
    weighIns: z
      .array(weighInFromAppSchema)
      .min(1)
      .max(WEIGH_INS_SEND_MOST)
      .refine((list) => new Set(list.map((w) => w.id)).size === list.length, { message: "each weighing once" }),
  })
  .strict();
export type WeighInsFromAppRequest = z.infer<typeof weighInsFromAppRequestSchema>;

/** What became of each weighing: kept ("added"); already kept with this id ("had"); the same weighing as one the person
 *  already has ("same"); removed by the person, as this id or as the same weighing from another app ("removed"); or not
 *  kept, its weight outside the range or its time more than a day ahead, or its id not the person's ("refused"). Only
 *  "added" changed anything. Every one is settled: the phone never sends it again. */
export const WEIGH_IN_STATUSES = ["added", "had", "same", "removed", "refused"] as const;
export type WeighInStatus = (typeof WEIGH_IN_STATUSES)[number];

export const weighInsFromAppResponseSchema = z
  .object({ results: z.array(z.object({ id: z.uuid(), status: z.enum(WEIGH_IN_STATUSES) }).strict()) })
  .strict();
export type WeighInsFromAppResponse = z.infer<typeof weighInsFromAppResponseSchema>;

// ── What the phone reads from its Android code, never trusted before this ───────────────────────────

/** Each weighing Health Connect holds in the time asked, as `[its id, when (epoch ms), kilograms, the app's package, the
 *  app's name or null]`. An iPhone's are read through `phoneAppleWeighInsSchema` and handed on in this shape. */
export const phoneWeighInsSchema = z
  .array(z.tuple([z.string().min(1).max(200), z.number(), z.number(), z.string().max(255), z.string().max(200).nullable()]))
  .max(WEIGH_INS_READ_MOST);
export type PhoneWeighIns = z.infer<typeof phoneWeighInsSchema>;

// ── The phone's own file for a person's weigh-ins (`apps/mobile/src/watch/weightSync.ts`) ───────────

/** The most weighings remembered as sent. */
export const WEIGHT_DONE_MOST = 4000;
/** Health Connect's ids of the weighings the server has answered, each with its time, so none is sent twice; and the last
 *  look. Whether the person set up Health Connect is in a file of its own (`healthConnectFileSchema`). */
export const weightFileSchema = z.object({
  version: z.literal(1),
  done: z.array(z.tuple([z.string().min(1).max(200), z.number()])).max(WEIGHT_DONE_MOST),
  last: z.object({ at: z.number(), added: z.number().int().min(0) }).nullable(),
});
export type WeightFile = z.infer<typeof weightFileSchema>;

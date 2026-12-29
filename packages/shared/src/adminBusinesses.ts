// Businesses and their plans, and the free trial codes, on Kd's admin page (ROADMAP Stage 2 item 14d; Kd, 2026-12-29,
// `rulings/2026-12-29-14d.md`). A business's days are its own, in its time zone, so they are sent as calendar days.
import { z } from "zod";
import { timeZoneNameSchema } from "./appMinutes.js";
import { calendarDaySchema } from "./plan.js";
import { GYM_TRIAL_DAYS } from "./orgs.js";
import { adminPeopleCursorSchema, adminTextSchema } from "./admin.js";

/** The furthest ahead a free trial's last day or a code's last day can be set: a guard against a typing slip. */
export const ADMIN_TRIAL_DAYS_MOST = 365;

/** Where a business stands: on our free trial; paying; paying while Paddle or Razorpay is in its test mode, which takes no
 *  money; its plan or trial over; never started one; or closed. A business is of one kind only. */
export const adminBusinessKindSchema = z.enum(["trial", "paying", "test", "ended", "none", "closed"]);
export type AdminBusinessKind = z.infer<typeof adminBusinessKindSchema>;

const paidPlan = {
  /** `renews`: `on` is the next payment. `ends`: set to end on `on`. `failed`: the last payment did not go through.
   *  `starts`: nothing paid yet, the first payment is on `on`. */
  state: z.enum(["renews", "ends", "failed", "starts"]),
  on: calendarDaySchema.nullable(),
};
export const adminBusinessPlanSchema = z.discriminatedUnion("kind", [
  /** Null: a plan of ours with no last day. */
  z.object({ kind: z.literal("trial"), lastDay: calendarDaySchema.nullable() }).strict(),
  z.object({ kind: z.literal("paying"), ...paidPlan }).strict(),
  z.object({ kind: z.literal("test"), ...paidPlan }).strict(),
  /** `never`: it never paid us. `before`: it did. `owes`: its payment failed and its provider still tries it. */
  z.object({ kind: z.literal("ended"), on: calendarDaySchema.nullable(), paid: z.enum(["never", "before", "owes"]) }).strict(),
  z.object({ kind: z.literal("none") }).strict(),
  z.object({ kind: z.literal("closed") }).strict(),
]);
export type AdminBusinessPlan = z.infer<typeof adminBusinessPlanSchema>;

export const adminBusinessSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    city: z.string().nullable(),
    ownerName: z.string().nullable(),
    /** Null: the owner's account was deleted. */
    ownerEmail: z.string().nullable(),
    signedUpAt: z.iso.datetime(),
    /** Everybody in its app, its owner and staff included, as its own page counts them. */
    members: z.number().int().nonnegative(),
    plan: adminBusinessPlanSchema,
    /** What Kd may do to its free trial: move its last day, start it again (it ended and never paid), or nothing. */
    give: z.enum(["days", "again"]).nullable(),
    /** The business's own today, which the last day is picked from. */
    today: calendarDaySchema,
  })
  .strict();
export type AdminBusiness = z.infer<typeof adminBusinessSchema>;

export const adminBusinessesQuerySchema = z
  .object({
    search: adminTextSchema.trim().min(1).max(100).optional(),
    plan: adminBusinessKindSchema.optional(),
    after: adminPeopleCursorSchema.optional(),
  })
  .strict();
export type AdminBusinessesQuery = z.infer<typeof adminBusinessesQuerySchema>;

export const adminBusinessesResponseSchema = z.object({ businesses: z.array(adminBusinessSchema), next: adminPeopleCursorSchema.nullable() }).strict();
export type AdminBusinessesResponse = z.infer<typeof adminBusinessesResponseSchema>;

const howMany = z.number().int().nonnegative();
/** How many businesses there are of each kind, which add up to `everyone`; and how many free trial codes can still be used. */
export const adminBusinessesSummarySchema = z
  .object({ everyone: howMany, trial: howMany, paying: howMany, test: howMany, ended: howMany, none: howMany, closed: howMany, codesUnused: howMany })
  .strict();
export type AdminBusinessesSummary = z.infer<typeof adminBusinessesSummarySchema>;

/** A free trial's new last day. `seen` is the last day the page showed, or null where the trial had ended: anything else on the
 *  server, and nothing is changed. The day itself is sent, never a number of days, so a press sent twice changes it once. */
export const adminTrialDayRequestSchema = z.object({ lastDay: calendarDaySchema, seen: calendarDaySchema.nullable() }).strict();
export type AdminTrialDayRequest = z.infer<typeof adminTrialDayRequestSchema>;
export const adminTrialDayResponseSchema = z.object({ business: adminBusinessSchema }).strict();
export type AdminTrialDayResponse = z.infer<typeof adminTrialDayResponseSchema>;

// ── Free trial codes ─────────────────────────────────────────────────────────

/** A code for a longer first free trial gives more than the usual days. */
export const ADMIN_CODE_DAYS_LEAST = GYM_TRIAL_DAYS + 1;
/** The most codes one press makes. */
export const ADMIN_CODES_AT_ONCE = 50;
export const ADMIN_CODE_NOTE_MOST = 100;
export const ADMIN_CODES_PAGE = 50;

const codeNote = adminTextSchema.trim().max(ADMIN_CODE_NOTE_MOST);
/** `pressId`: made by the page for one press, so that press sent twice makes its codes once. */
export const adminMakeCodesRequestSchema = z
  .object({
    pressId: z.uuid(),
    days: z.number().int().min(ADMIN_CODE_DAYS_LEAST).max(ADMIN_TRIAL_DAYS_MOST),
    count: z.number().int().min(1).max(ADMIN_CODES_AT_ONCE),
    note: codeNote,
    /** The last day a code can be used, on the admin's own calendar (`zone`). */
    lastDay: calendarDaySchema,
    zone: timeZoneNameSchema,
  })
  .strict();
export type AdminMakeCodesRequest = z.infer<typeof adminMakeCodesRequestSchema>;
/** The codes made. That press sent again, asking the same, is answered with the same ones. */
export const adminMakeCodesResponseSchema = z.object({ codes: z.array(z.string()).min(1).max(ADMIN_CODES_AT_ONCE), usableUntil: z.iso.datetime() }).strict();
export type AdminMakeCodesResponse = z.infer<typeof adminMakeCodesResponseSchema>;

/** A second free trial for one owner, by their email address, however they spell it. */
export const adminSecondTrialRequestSchema = z.object({ pressId: z.uuid(), email: z.string().trim().max(254).pipe(z.email()), note: codeNote }).strict();
export type AdminSecondTrialRequest = z.infer<typeof adminSecondTrialRequestSchema>;
export const adminSecondTrialResponseSchema = z
  .object({
    code: z.string(),
    usableUntil: z.iso.datetime(),
    /** False: nobody has a confirmed account with this address yet, so the code works once they sign in with it. */
    hasAccount: z.boolean(),
  })
  .strict();
export type AdminSecondTrialResponse = z.infer<typeof adminSecondTrialResponseSchema>;

export const adminCodeSchema = z
  .object({
    id: z.uuid(),
    /** The code itself while it can still be used; null once it is used, cancelled or out of date, and for one the server
     *  cannot open. */
    code: z.string().nullable(),
    /** The code's first letters. Null: made by the old command, which did not keep them. */
    firstLetters: z.string().nullable(),
    /** The days of a longer first free trial; null for a second free trial for one owner, which has the usual days. */
    days: z.number().int().nullable(),
    note: z.string(),
    madeAt: z.iso.datetime(),
    usableUntil: z.iso.datetime(),
    state: z.enum(["unused", "used", "cancelled", "too_late"]),
    /** The business that used it, and when; the name is null where the business is gone. */
    used: z.object({ business: z.string().nullable(), at: z.iso.datetime() }).strict().nullable(),
  })
  .strict();
export type AdminCode = z.infer<typeof adminCodeSchema>;
export const adminCodesQuerySchema = z.object({ after: adminPeopleCursorSchema.optional() }).strict();
export type AdminCodesQuery = z.infer<typeof adminCodesQuerySchema>;
export const adminCodesResponseSchema = z.object({ codes: z.array(adminCodeSchema).max(ADMIN_CODES_PAGE), next: adminPeopleCursorSchema.nullable() }).strict();
export type AdminCodesResponse = z.infer<typeof adminCodesResponseSchema>;
export const adminCodeResponseSchema = z.object({ code: adminCodeSchema }).strict();
export type AdminCodeResponse = z.infer<typeof adminCodeResponseSchema>;

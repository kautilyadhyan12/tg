// The admin page (ROADMAP Stage 2 item 14a-i; Kd, 2026-11-07 and 2026-11-08): Kd's own page, on
// the website only, listing the people who use the app and setting one person's meal scans or route
// plans a day. Only what running the app needs: never a health answer, a weight, a photo or a run
// (14a-iii counts what a person saved, never what it was).
import { z } from "zod";
import { meteredWindowSchema } from "./entitlements.js";
import { timeZoneNameSchema } from "./appMinutes.js";
import { calendarDaySchema } from "./plan.js";
import { FRESH_CODE_MINUTES } from "./auth.js";
import { ownSubscriptionSchema } from "./subscription.js";
import { websiteReportReasonSchema } from "./websiteSafety.js";

// ── BUSINESS WEBSITES (Q6; Kd, 2026-12-12, rulings/2026-12-12-q6-plan.md) ──
//
// Take this website down: a complaint about a business's website is acted on in a minute, before any server company's
// deadline. Found by its address, pasted whole as a complaint quotes it, or by the business's name.

/** The most businesses one search lists. */
export const ADMIN_PAGES_LISTED = 20;
/** `q` left out or empty: the websites changed most recently, so a complaint can be acted on without knowing the address. */
export const adminPagesQuerySchema = z.object({ q: z.string().trim().max(200).optional() }).strict();
export type AdminPagesQuery = z.infer<typeof adminPagesQuerySchema>;

/** Live: visitors see it. Not live: the business has not published it, or the business is closed or has no plan. Taken down:
 *  KWAZO took it offline, and only KWAZO puts it back. */
export const adminPageStatusSchema = z.enum(["live", "not_live", "taken_down"]);
export type AdminPageStatus = z.infer<typeof adminPageStatusSchema>;

export const adminPageSchema = z
  .object({
    gymId: z.uuid(),
    name: z.string(),
    city: z.string().nullable(),
    /** The website's own address. */
    address: z.string(),
    status: adminPageStatusSchema,
    takenDownAt: z.string().nullable(),
  })
  .strict();
export type AdminPage = z.infer<typeof adminPageSchema>;
export const adminPagesResponseSchema = z.object({ pages: z.array(adminPageSchema).max(ADMIN_PAGES_LISTED), more: z.boolean() }).strict();
export type AdminPagesResponse = z.infer<typeof adminPagesResponseSchema>;
export const adminPageResponseSchema = z.object({ page: adminPageSchema }).strict();
export type AdminPageResponse = z.infer<typeof adminPageResponseSchema>;
/** Taken down: the website; whether this press took it down (`took`; false where it was down already, and nobody is emailed
 *  again); its owners who can be emailed (an active account with a proved address), and how many of them the email reached. */
export const adminTakeDownResponseSchema = z
  .object({ page: adminPageSchema, took: z.boolean(), owners: z.number().int().nonnegative(), emailed: z.number().int().nonnegative() })
  .strict();
export type AdminTakeDownResponse = z.infer<typeof adminTakeDownResponseSchema>;

/** Reports of business websites still to look at, the newest first (Q6). */
export const ADMIN_REPORTS_LISTED = 50;
export const adminReportSchema = z
  .object({
    id: z.uuid(),
    page: adminPageSchema,
    reason: websiteReportReasonSchema,
    details: z.string(),
    at: z.string(),
  })
  .strict();
export type AdminReport = z.infer<typeof adminReportSchema>;
export const adminReportsResponseSchema = z.object({ reports: z.array(adminReportSchema).max(ADMIN_REPORTS_LISTED), more: z.boolean() }).strict();
export type AdminReportsResponse = z.infer<typeof adminReportsResponseSchema>;

/** The most Kd can set a day, either feature: a guard against a typing slip, not a plan. */
export const ADMIN_LIMIT_MAX = 100;

/** The features he sets: a meal scan (a meal photo or a pack's label) and a run's route plan. */
export const adminLimitFeatureSchema = z.enum(["meal_scan", "route_gen"]);
export type AdminLimitFeature = z.infer<typeof adminLimitFeatureSchema>;

/** Where the next page starts: the last row's sign-up instant in microseconds, and its id. */
export const adminPeopleCursorSchema = z.string().regex(/^\d{1,17}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

/** How a person has the app (14c; Kd, 2026-12-29): they pay for KWAZO Pro themselves, Kd gave it to them free, a
 *  business covers them, or none of these. Somebody with more than one is under each; `free` is nobody else's. */
export const adminPlanKindSchema = z.enum(["paying", "gift", "business", "free"]);
export type AdminPlanKind = z.infer<typeof adminPlanKindSchema>;

export const adminPeopleQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(100).optional(),
    plan: adminPlanKindSchema.optional(),
    after: adminPeopleCursorSchema.optional(),
  })
  .strict();
export type AdminPeopleQuery = z.infer<typeof adminPeopleQuerySchema>;

/** What a person gets of one feature now, and whether that is Kd's number. */
export const adminAllowanceSchema = z
  .object({ window: meteredWindowSchema, limit: z.number().int().nonnegative(), yours: z.boolean() })
  .strict();
export type AdminAllowance = z.infer<typeof adminAllowanceSchema>;

export const adminPersonSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    email: z.string().nullable(),
    signedUpAt: z.iso.datetime(),
    lastSeenAt: z.iso.datetime().nullable(),
    /** Their own live KWAZO Pro, as their phone shows it: bought at a store, or (`from` "gift") given in RevenueCat's
     *  dashboard. */
    own: ownSubscriptionSchema.nullable(),
    /** KWAZO Pro free from Kd, given on the admin page: the moment it ends. */
    giftUntil: z.iso.datetime().nullable(),
    /** The gyms whose live plan they get, by name. */
    gyms: z.array(z.string()),
    mealScans: adminAllowanceSchema,
    routePlans: adminAllowanceSchema,
  })
  .strict();
export type AdminPerson = z.infer<typeof adminPersonSchema>;

export const adminPeopleResponseSchema = z
  .object({ people: z.array(adminPersonSchema), next: adminPeopleCursorSchema.nullable() })
  .strict();
export type AdminPeopleResponse = z.infer<typeof adminPeopleResponseSchema>;

/** How many people have the app each way, and what AI has cost since the month began in the admin's own zone (14c).
 *  Somebody with two is counted under both, so the kinds can add up to more than `everyone`. */
export const adminPeopleSummaryQuerySchema = z.object({ zone: timeZoneNameSchema }).strict();
export type AdminPeopleSummaryQuery = z.infer<typeof adminPeopleSummaryQuerySchema>;
export const adminPeopleSummarySchema = z
  .object({
    everyone: z.number().int().nonnegative(),
    paying: z.number().int().nonnegative(),
    gift: z.number().int().nonnegative(),
    business: z.number().int().nonnegative(),
    free: z.number().int().nonnegative(),
    aiCostMicro: z.number().int().nonnegative(),
  })
  .strict();
export type AdminPeopleSummary = z.infer<typeof adminPeopleSummarySchema>;

/** The people one press changes. */
const tickedPeopleSchema = z
  .array(z.uuid())
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, { message: "each person once" });

/** Set, or with null take back, one feature's number for these people. */
export const adminSetLimitsRequestSchema = z
  .object({
    userIds: tickedPeopleSchema,
    feature: adminLimitFeatureSchema,
    perDay: z.number().int().min(0).max(ADMIN_LIMIT_MAX).nullable(),
  })
  .strict();
export type AdminSetLimitsRequest = z.infer<typeof adminSetLimitsRequestSchema>;

/** What the press did: changed, already so, or not a person using the app (none, or deleted). */
export const adminSetLimitsResponseSchema = z
  .object({ changed: z.number().int().nonnegative(), unchanged: z.number().int().nonnegative(), notFound: z.number().int().nonnegative() })
  .strict();
export type AdminSetLimitsResponse = z.infer<typeof adminSetLimitsResponseSchema>;

// ── KWAZO Pro free from Kd (14c; Kd, 2026-12-29, rulings/2026-12-29-14-admin-control-plan.md) ──

/** The most days one press gives: a guard against a typing slip. */
export const ADMIN_GIFT_DAYS_MAX = 365;

/** `pressId` names one press: sent twice, it gives the days once. */
export const adminGiveProRequestSchema = z
  .object({ pressId: z.uuid(), userIds: tickedPeopleSchema, days: z.number().int().min(1).max(ADMIN_GIFT_DAYS_MAX) })
  .strict();
export type AdminGiveProRequest = z.infer<typeof adminGiveProRequestSchema>;

/** Who has it now and until when; how many were left as they are, holding a KWAZO Pro of their own; and how many are not
 *  people using the app (none, or deleted). */
export const adminGiveProResponseSchema = z
  .object({
    given: z.array(z.object({ id: z.uuid(), until: z.iso.datetime() }).strict()),
    hadOwn: z.number().int().nonnegative(),
    notFound: z.number().int().nonnegative(),
  })
  .strict();
export type AdminGiveProResponse = z.infer<typeof adminGiveProResponseSchema>;

export const adminTakeBackProRequestSchema = z.object({ userIds: tickedPeopleSchema }).strict();
export type AdminTakeBackProRequest = z.infer<typeof adminTakeBackProRequestSchema>;
export const adminTakeBackProResponseSchema = z
  .object({ takenBack: z.number().int().nonnegative(), hadNone: z.number().int().nonnegative(), notFound: z.number().int().nonnegative() })
  .strict();
export type AdminTakeBackProResponse = z.infer<typeof adminTakeBackProResponseSchema>;

// ── What you did (14c): every change made on the admin page, newest first ──

export const ADMIN_CHANGES_PAGE = 50;
export const adminChangesQuerySchema = z.object({ before: z.string().regex(/^\d{1,18}$/).optional() }).strict();
export type AdminChangesQuery = z.infer<typeof adminChangesQuerySchema>;

const changeBase = { id: z.string(), at: z.iso.datetime() };
/** Null: the account was deleted. */
const changedPerson = { person: z.object({ name: z.string(), email: z.string().nullable() }).strict().nullable() };
/** Null: the business is gone. */
const changedBusiness = { business: z.string().nullable() };
export const adminChangeSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("limit"), ...changeBase, ...changedPerson, feature: adminLimitFeatureSchema, perDay: z.number().int().nullable() })
    .strict(),
  z.object({ kind: z.literal("pro_given"), ...changeBase, ...changedPerson, days: z.number().int(), until: z.iso.datetime() }).strict(),
  /** `until`: when it would have ended. */
  z.object({ kind: z.literal("pro_taken_back"), ...changeBase, ...changedPerson, until: z.iso.datetime() }).strict(),
  z.object({ kind: z.literal("website_taken_down"), ...changeBase, ...changedBusiness }).strict(),
  z.object({ kind: z.literal("website_put_back"), ...changeBase, ...changedBusiness }).strict(),
  z.object({ kind: z.literal("report_done"), ...changeBase, ...changedBusiness }).strict(),
]);
export type AdminChange = z.infer<typeof adminChangeSchema>;
export const adminChangesResponseSchema = z.object({ changes: z.array(adminChangeSchema).max(ADMIN_CHANGES_PAGE), next: z.string().nullable() }).strict();
export type AdminChangesResponse = z.infer<typeof adminChangesResponseSchema>;

/** The admin door (Kd, 2026-11-08): a fresh sign-in code, then his own password; open 12 hours. */
export const ADMIN_PASSWORD_MIN = 12;
export const ADMIN_DOOR_HOURS = 12;
/** How long after a sign-in its code still counts as fresh at the door: the one fresh-code rule. */
export const ADMIN_FRESH_MINUTES = FRESH_CODE_MINUTES;

export const adminPasswordRequestSchema = z.object({ password: z.string().min(ADMIN_PASSWORD_MIN).max(200) }).strict();
export type AdminPasswordRequest = z.infer<typeof adminPasswordRequestSchema>;

/** Where the admin account stands at the door: whether a password is made yet, whether the door
 *  is open (and until when), and whether its sign-in is fresh enough to open it. */
export const adminDoorStateSchema = z
  .object({ passwordSet: z.boolean(), open: z.boolean(), openUntil: z.iso.datetime().nullable(), fresh: z.boolean() })
  .strict();
export type AdminDoorState = z.infer<typeof adminDoorStateSchema>;

// ── Each person's days (ROADMAP Stage 2 item 14a-ii) ─────────────────────────
// Each day is the person's own, in their phone's time zone; somebody whose phone has sent none yet is
// read in the admin's own time zone, which the page sends. Cost is in micro-dollars, whole numbers.

/** How many days a person's page shows at a time, and how many people a day's page. */
export const ADMIN_DAYS_PAGE = 30;
export const ADMIN_DAY_PEOPLE_PAGE = 50;

export const adminPersonDaysQuerySchema = z
  .object({
    /** The admin's own time zone, for a person whose phone has sent none. */
    zone: timeZoneNameSchema,
    /** The days before this one; absent, the days up to the person's today. */
    before: calendarDaySchema.optional(),
    /** The zone the first page was read in (its `zone`), so every page of one list is cut in the
     *  same zone even after the person's phone sends from another. */
    dayZone: timeZoneNameSchema.optional(),
  })
  .strict();
export type AdminPersonDaysQuery = z.infer<typeof adminPersonDaysQuerySchema>;

/** What the person saved in the app that day, by feature (14a-iii; Kd, 2026-11-17), on the day it was
 *  saved: counts only, never what they ate, what they weighed or where they ran. A meal scan counts here
 *  once its meal is saved; `mealScans` beside it is every scan made, saved or not, as the limit counts. */
export const adminDayUsedSchema = z
  .object({
    /** Meals saved from a meal photo's scan. */
    mealPhotosSaved: z.number().int().nonnegative(),
    /** Foods saved from a pack's label. */
    packLabelsSaved: z.number().int().nonnegative(),
    /** Meals saved without a photo: typed, picked from a list, a saved pack or their plan. */
    mealsByHand: z.number().int().nonnegative(),
    runsSaved: z.number().int().nonnegative(),
    workoutsSaved: z.number().int().nonnegative(),
    /** Saved on Progress: a weight typed in Get started or Settings is not one. */
    bodyMeasurements: z.number().int().nonnegative(),
  })
  .strict();
export type AdminDayUsed = z.infer<typeof adminDayUsedSchema>;

export const adminDayNumbersSchema = z
  .object({
    /** Null: their phone had not counted time in the app yet on that day. */
    minutes: z.number().int().nonnegative().nullable(),
    mealScans: z.number().int().nonnegative(),
    routePlans: z.number().int().nonnegative(),
    costMicro: z.number().int().nonnegative(),
    used: adminDayUsedSchema,
  })
  .strict();
export type AdminDayNumbers = z.infer<typeof adminDayNumbersSchema>;

export const adminPersonDaySchema = adminDayNumbersSchema.extend({ day: calendarDaySchema }).strict();
export type AdminPersonDay = z.infer<typeof adminPersonDaySchema>;

export const adminPersonDaysResponseSchema = z
  .object({
    person: z.object({ id: z.uuid(), name: z.string(), email: z.string().nullable() }).strict(),
    /** The time zone the days are read in, and whether it is their phone's (else the admin's). */
    zone: z.string(),
    zoneFromPhone: z.boolean(),
    /** Their today, in that zone. */
    today: calendarDaySchema,
    /** Newest first, from their today (or the day before `before`) back to their sign-up day. */
    days: z.array(adminPersonDaySchema),
    /** The `before` of the next, earlier page; null at their sign-up day. */
    next: calendarDaySchema.nullable(),
  })
  .strict();
export type AdminPersonDaysResponse = z.infer<typeof adminPersonDaysResponseSchema>;

export const adminDayQuerySchema = z
  .object({
    zone: timeZoneNameSchema,
    /** How many people of the day's list to skip: the last page's `next`. */
    from: z.string().regex(/^\d{1,6}$/).optional(),
  })
  .strict();
export type AdminDayQuery = z.infer<typeof adminDayQuerySchema>;

export const adminDayPersonSchema = adminDayNumbersSchema
  .extend({ id: z.uuid(), name: z.string(), email: z.string().nullable() })
  .strict();
export type AdminDayPerson = z.infer<typeof adminDayPersonSchema>;

export const adminDayResponseSchema = z
  .object({
    day: calendarDaySchema,
    /** Everyone who used the app that day: time in the app, a scan, a route plan, a cost or anything saved. */
    totals: z
      .object({
        people: z.number().int().nonnegative(),
        minutes: z.number().int().nonnegative(),
        mealScans: z.number().int().nonnegative(),
        routePlans: z.number().int().nonnegative(),
        costMicro: z.number().int().nonnegative(),
      })
      .strict(),
    /** Most time in the app first, then most meal scans, route plans and cost. */
    people: z.array(adminDayPersonSchema),
    next: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type AdminDayResponse = z.infer<typeof adminDayResponseSchema>;

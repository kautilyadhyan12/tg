// WHERE A BUSINESS'S VISITORS CAME FROM (ROADMAP Stage 2 item 29, Q4 with Q5; spec Part 3 §16.11). The card's QR and the
// copied link carry one short word (`?from=print`); the website sends it with the visit, and with a Join, so the business
// sees how many opened its website, and how many asked to join, from each. Counted as a number a day for each business and
// word: nothing about a person is kept, no address, no device. A word not on the list counts as "other".
import { z } from "zod";

/** The words a card's QR or the copied link carries, in the order Your website lists them: the card to print, the card to
 *  post, the copied link (Kd, 2026-12-18: one design in two sizes). */
export const WEBSITE_SOURCES = ["print", "post", "link"] as const;
export type WebsiteSource = (typeof WEBSITE_SOURCES)[number];

/** Everything else: a typed address, Google, a link shared without a word. */
export const WEBSITE_OTHER_SOURCE = "other" as const;
export type WebsiteVisitSource = WebsiteSource | typeof WEBSITE_OTHER_SOURCE;
export const WEBSITE_VISIT_SOURCES = [...WEBSITE_SOURCES, WEBSITE_OTHER_SOURCE] as const;

/** The word on Your website's Open button: the business looking at its own website, which is never counted as a visit, as
 *  website builders leave out their owners' own visits. A visitor who adds it only goes uncounted. */
export const WEBSITE_OWN_LOOK = "yours" as const;

/** The word in an address's `from`, or "other" for anything not on the list (never an error: a visitor typed it). */
export function websiteSourceOf(value: unknown): WebsiteVisitSource {
  return WEBSITE_SOURCES.find((word) => word === value) ?? WEBSITE_OTHER_SOURCE;
}

/** The `from` a page sends: any short text, read with `websiteSourceOf`; a longer one is refused as nobody's. */
export const websiteFromSchema = z.string().max(40).optional();

/** A visit, sent by the website once it is on the screen. */
export const websiteVisitRequestSchema = z.object({ from: websiteFromSchema }).strict();
export type WebsiteVisitRequest = z.infer<typeof websiteVisitRequestSchema>;

/** The days Your website counts back, today in the business's own time zone included. */
export const WEBSITE_VISITS_DAYS = 30;

const countSchema = z.number().int().nonnegative();
export const websiteVisitRowSchema = z.object({ source: z.enum(WEBSITE_VISIT_SOURCES), opened: countSchema, asked: countSchema }).strict();
export type WebsiteVisitRow = z.infer<typeof websiteVisitRowSchema>;

/** Your website's visits: from `from` to today, one row for each source in the list's order, a zero included. */
export const websiteVisitsSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    rows: z.array(websiteVisitRowSchema).length(WEBSITE_VISIT_SOURCES.length),
  })
  .strict();
export type WebsiteVisits = z.infer<typeof websiteVisitsSchema>;
export const websiteVisitsResponseSchema = z.object({ visits: websiteVisitsSchema }).strict();
export type WebsiteVisitsResponse = z.infer<typeof websiteVisitsResponseSchema>;

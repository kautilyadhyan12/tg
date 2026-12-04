// THE DAY A NEW VERSION TAKES EFFECT FOR A BUSINESS (ROADMAP Stage 4 item 15d; Business Terms 12.2, Data Processing
// Agreement 5.2): its owners are emailed at least 30 days before it.
//
// The day is the business's own, counted from when its email was claimed: the first day, in its own time zone, that
// starts more than 30 days and one more day after the claim. The extra day covers the time between the claim and the
// email going out (a run sends within minutes, each send gives up after ten seconds, and a claim is taken over after an
// hour), so the email always goes 30 whole days or more before the day it names. Never before the version's own date,
// the one the document shows. An owner a first email did not reach is emailed the same day later, only while that still
// holds (`stillInTime`). Pure: no clock, the caller hands in the claim's time.
import { BUSINESS_DOCUMENT_KEYS, BUSINESS_TERMS_NOTICE_DAYS, type BusinessDocumentFacts, type BusinessDocumentKey } from "@app/shared";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The time allowed between a claim and its email. */
export const SEND_SLACK_DAYS = 1;
/** The time allowed between a later run's claim and its emails to the owners a first email did not reach. */
export const RETRY_SLACK_MS = 60 * 60 * 1000;

/** "YYYY-MM-DD" in `timeZone`; UTC when the zone is not one the runtime knows. */
function localDay(at: Date, timeZone: string): string {
  const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone }).format(at);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" }).format(at);
  }
}

/** The calendar day after `day`. */
function nextDay(day: string): string {
  const [y = 1970, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** The first day in `timeZone` that starts more than `ms` after `at`. */
function firstDayAfter(at: Date, ms: number, timeZone: string): string {
  return nextDay(localDay(new Date(at.getTime() + ms), timeZone));
}

/** The day the new version takes effect for a business whose email was claimed at `claimedAt`. */
export function takesEffectOn(updatedOn: string, claimedAt: Date, timeZone: string): string {
  const day = firstDayAfter(claimedAt, (BUSINESS_TERMS_NOTICE_DAYS + SEND_SLACK_DAYS) * DAY_MS, timeZone);
  return day > updatedOn ? day : updatedOn;
}

/** Whether an email about `day`, claimed at `claimedAt`, still goes 30 whole days or more before `day` starts in the
 *  business's time zone. Until then an owner the first email did not reach is emailed again; after, never. */
export function stillInTime(day: string, claimedAt: Date, timeZone: string): boolean {
  return day >= firstDayAfter(claimedAt, BUSINESS_TERMS_NOTICE_DAYS * DAY_MS + RETRY_SLACK_MS, timeZone);
}

/** One acceptance as the rule reads it: the stored document name and the version. */
export interface Accepted {
  document: string;
  version: string;
}

/** The documents whose owners are to be told: the business accepted an earlier version and not the current one. A
 *  business that never accepted a document is asked on its first visit instead (15c), never emailed: nothing it
 *  agreed to is changing. */
export function documentsToTell(
  accepted: readonly Accepted[],
  documents: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>>,
  stored: Readonly<Record<BusinessDocumentKey, string>>,
): BusinessDocumentKey[] {
  return BUSINESS_DOCUMENT_KEYS.filter((key) => {
    const mine = accepted.filter((a) => a.document === stored[key]);
    return mine.length > 0 && !mine.some((a) => a.version === documents[key].version);
  });
}

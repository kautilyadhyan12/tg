// A BUSINESS'S WEBSITE, KEPT SAFE (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`).
//
// Every business's website has Report this page. Who takes complaints is named once, where a website's terms name it, as
// India's rules ask: the name and the address of whoever acknowledges a complaint within 24 hours and settles it within 15
// days (Kd named himself, without a title: "i am not officer"; and not on every page: "is it really needed to be mention ?",
// 2026-12-12), in the Terms of Use (15.3) and the Business Terms (14.2). And
// KWAZO can take a website offline from Kd's admin page in a minute; only KWAZO puts it back, and the business is told.
import { z } from "zod";
import { LEGAL_FACTS, LEGAL_OWNER } from "./legal.js";
import { ROBOT_CHECK_TOKEN_MAX_CHARS } from "./robotCheck.js";

/** Who takes complaints about a business's website, and where (Kd, 2026-12-12: himself, at the support address). */
export const COMPLAINTS_CONTACT = {
  name: LEGAL_OWNER,
  email: LEGAL_FACTS.supportEmail ?? "support@getkwazo.com",
} as const;

// ── REPORT THIS PAGE (Kd, 2026-12-12, at the click-through: "they should press a button that will report it and their
// reason ... no email button will be shown the email adress they know how to email") ──
//
// The visitor picks what is wrong and may add a few words; the page is the one the form was sent from, never an address
// anybody typed. Nobody is asked who they are. The report is kept, listed on Kd's admin page and emailed to the support
// address; the address is also written under the form, for anybody who would rather email.

/** What is wrong with a page, from a fixed list. */
export const WEBSITE_REPORT_REASONS = ["scam", "false", "not_theirs", "illegal", "other"] as const;
export const websiteReportReasonSchema = z.enum(WEBSITE_REPORT_REASONS);
export type WebsiteReportReason = z.infer<typeof websiteReportReasonSchema>;
export const WEBSITE_REPORT_REASON_WORDS: Record<WebsiteReportReason, string> = {
  scam: "It's a scam or asks for payment details",
  false: "False or misleading information",
  not_theirs: "Uses someone else's words or photos",
  illegal: "Illegal, harmful or offensive",
  other: "Something else",
};
export const WEBSITE_REPORT_DETAILS_CHARS = 1000;

export const websiteReportRequestSchema = z
  .object({
    reason: websiteReportReasonSchema,
    details: z.string().max(WEBSITE_REPORT_DETAILS_CHARS).optional(),
    /** A field no person sees; a robot filling every field fills it. */
    trap: z.string().max(200).optional(),
    robotToken: z.string().min(1).max(ROBOT_CHECK_TOKEN_MAX_CHARS),
  })
  .strict();
export type WebsiteReportRequest = z.infer<typeof websiteReportRequestSchema>;
export const websiteReportResponseSchema = z.object({ received: z.literal(true) }).strict();

/** Report this page, at the foot of every business's website. */
export const REPORT_PAGE_WORDS = {
  button: "Report this page",
  heading: "Report this page to KWAZO",
  question: "What's wrong with this page?",
  details: "Tell us more (optional)",
  send: "Send report",
  sending: "Sending…",
  needsReason: "Choose what's wrong with this page.",
  done: "Thank you. We've received your report and will look into it within 24 hours.",
  failed: "We couldn't send your report. Please try again.",
  tooMany: "Too many reports have been sent from this connection. Please try again later, or email us.",
  pageBusy: "This page has had many reports in the last hour. Please try again later, or email us.",
  emailInstead: `You can also email us at ${COMPLAINTS_CONTACT.email}.`,
  close: "Close",
} as const;

/** The email to the support address when a page is reported. */
export const WEBSITE_REPORTED_WORDS = {
  subject: (business: string): string => `A visitor reported ${business}'s website`,
  lines: (business: string, address: string, reason: string): string[] => [
    `A visitor reported ${business}'s website, ${address}.`,
    `What they chose: ${reason}.`,
  ],
  noDetails: "They wrote nothing more.",
  admin: "Open Reports on your admin page to look at it, and to take the website down if it has to come down.",
} as const;

/** A website KWAZO took offline: what its owners read in Your website and in the email they are sent, and what Kd reads on
 *  his admin page. `day` is written as the reader reads dates ("12 December 2026"). */
export const WEBSITE_TAKEN_DOWN_WORDS = {
  banner: (day: string): string => `KWAZO took your website offline on ${day}. Visitors who open its link read that the page isn't available.`,
  ask: `To find out why, or to ask for it back, email ${COMPLAINTS_CONTACT.email}.`,
  /** Your website's bar while it is taken down: what is saved waits for it to be back. */
  bar: "Your website is offline: KWAZO took it down. What you save is kept for when it is back.",
  barChanged: "Not saved yet. Press Save to keep your changes for when your website is back.",
  /** The email to the business's owners. */
  emailSubject: "Your website has been taken offline",
  emailLines: (business: string, day: string): string[] => [
    `KWAZO took ${business}'s website offline on ${day}. Visitors who open its link read that the page isn't available.`,
    `To find out why, or to ask for it back, reply to this email or write to ${COMPLAINTS_CONTACT.email}.`,
    "Your memberships, members and everything else in KWAZO carry on as before.",
  ],
  // Kd's admin page.
  status: { live: "Live", not_live: "Not live", taken_down: "Taken down" },
  take: "Take this website down",
  put: "Put back online",
  takeAsk: (business: string): string => `Take ${business}'s website offline?`,
  takeWill: "Visitors will read that the page isn't available, and Google will drop it. Its owners are emailed. Only you can put it back.",
  putAsk: (business: string): string => `Put ${business}'s website back online?`,
  putWill: "Visitors see it again if the business has it published. Its owners are not emailed.",
  /** Said once it is offline: whether its owners were told, and what Kd does where they were not. */
  takenDone: (business: string): string => `${business}'s website is offline. Its owners have been emailed.`,
  takenNoOwner: (business: string): string => `${business}'s website is offline. It has no owner we can email, so nobody was told.`,
  takenNotEmailed: (business: string, missed: number): string =>
    `${business}'s website is offline. The email to ${String(missed)} of its owners didn't go: write to them from ${COMPLAINTS_CONTACT.email}.`,
  /** A website taken down already: nobody is emailed again. */
  alreadyDown: (business: string): string => `${business}'s website was already taken down.`,
  searchLabel: "Find a business website",
  searchHint: "Type the business's name, or paste the page's address from the complaint email. The newest websites are listed below.",
  search: "Find",
  none: (typed: string): string => `No business website found for “${typed}”.`,
  noneYet: "No business has saved a website yet.",
  more: "More businesses match. Type more of the name, or paste the website's address.",
  newest: "Websites changed most recently. Type a name above to find any other.",
  // Reports, on the admin page.
  reportsHeading: "Reports to look at",
  reportsNone: "No reports to look at.",
  reportsMore: "Showing the 50 newest. Mark each done to see the ones before them.",
  reportDone: "Mark as done",
  reportDoneSaid: "Marked as done.",
  reportNoWords: "No more words given.",
  heading: "Business websites",
  line: "Take a website offline after a complaint. Visitors then read that the page isn't available.",
  open: "Open website",
  putDone: (business: string): string => `${business}'s website is no longer taken down.`,
} as const;

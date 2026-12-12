// A BUSINESS'S WEBSITE, KEPT SAFE (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`).
//
// Every business's website has Report this page, which names who takes complaints, as India's rules ask: the name and
// the address of whoever acknowledges a complaint within 24 hours and settles it within 15 days (Kd named himself). And
// KWAZO can take a website offline from Kd's admin page in a minute; only KWAZO puts it back, and the business is told.
import { LEGAL_FACTS, LEGAL_OWNER } from "./legal.js";

/** Who takes complaints about a business's website, and where (Kd, 2026-12-12: himself, at the support address). */
export const COMPLAINTS_CONTACT = {
  name: LEGAL_OWNER,
  email: LEGAL_FACTS.supportEmail ?? "support@getkwazo.com",
} as const;

/** Report this page, at the foot of every business's website. */
export const REPORT_PAGE_WORDS = {
  button: "Report this page",
  heading: "Report this page to KWAZO",
  line: "KWAZO hosts this website for the business. Tell us if it is false or harmful, uses words or photos that aren't theirs, or asks you to pay them outside KWAZO.",
  how: `Email ${COMPLAINTS_CONTACT.email} with this page's address and what is wrong. We reply within 24 hours.`,
  officer: `Complaints are handled by our Grievance Officer, ${COMPLAINTS_CONTACT.name}.`,
  email: "Email us",
  copy: "Copy email address",
  copied: "Email address copied.",
  close: "Close",
  /** The email's subject, naming the page. */
  subject: (address: string): string => `Report: ${address}`,
  /** The email's first lines, for the person to finish. */
  body: (address: string): string => `Page: ${address}\n\nWhat is wrong:\n`,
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
  takenDone: (business: string, owners: number, emailed: number): string => {
    if (owners === 0) return `${business}'s website is offline. It has no owner we can email, so nobody was told.`;
    if (emailed === owners) return `${business}'s website is offline. Its owners have been emailed.`;
    return `${business}'s website is offline. The email to ${emailed === 0 ? "its owners" : `${String(owners - emailed)} of its owners`} didn't go: write to them from ${COMPLAINTS_CONTACT.email}.`;
  },
  /** A website taken down already: nobody is emailed again. */
  alreadyDown: (business: string): string => `${business}'s website was already taken down.`,
  searchLabel: "Find a business website",
  searchHint: "Paste the website's address from the complaint, or type the business's name.",
  search: "Find",
  none: (typed: string): string => `No business website found for “${typed}”.`,
  more: "More businesses match. Type more of the name, or paste the website's address.",
  heading: "Business websites",
  line: "Take a website offline after a complaint. Visitors then read that the page isn't available.",
  open: "Open website",
  putDone: (business: string): string => `${business}'s website is no longer taken down.`,
} as const;

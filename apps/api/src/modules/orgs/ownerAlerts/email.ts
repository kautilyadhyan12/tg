// The email to a business's owners about a change made in the console (Kd, 2026-12-04; rulings/2026-12-05-owner-alerts.md),
// written as security alerts are (Google's, Microsoft's): "Security alert", the activity's facts, "If this was you, you don't
// need to do anything", and one button, Review activity, to KWAZO's own page, where it is answered Yes or No.
// KWAZO's own letter (`kwazoEmail`), as the email before new Business Terms is.
import { OWNER_ALERT_WORDS } from "@app/shared";
import type { EmailMessage } from "../../../email/resend.js";
import { BRAND, kwazoEmail, type EmailBlock } from "../../../email/layout.js";

export interface OwnerAlertEmailWords {
  to: string;
  /** The owner's name, or null for none. */
  ownerName: string | null;
  businessName: string;
  actorName: string;
  /** The owner it goes to made the change. */
  isYou: boolean;
  /** What was done, as Staff activity says it. */
  line: string;
  /** "5 Dec 2026 at 2:04 pm (Central Standard Time)", in the business's own time, its name said. */
  when: string;
  browser: string | null;
  link: string;
}

/** A name as an email prints it: one line, no control characters. */
const oneLine = (s: string): string => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, 120);

export function ownerAlertEmail(w: OwnerAlertEmailWords): EmailMessage {
  const W = OWNER_ALERT_WORDS;
  const business = oneLine(w.businessName) || "your business";
  const actor = oneLine(w.actorName) || "Somebody";
  const line = oneLine(w.line);
  const who = w.isYou ? W.you : actor;
  const firstName = w.ownerName === null ? "" : (oneLine(w.ownerName).split(" ")[0] ?? "");
  const body: EmailBlock[] = [
    { kind: "paragraph", text: w.isYou ? W.noticedYou : W.noticedOther(business) },
    {
      kind: "details",
      title: W.detailsTitle,
      rows: [
        { label: W.who, value: who },
        { label: W.what, value: line },
        { label: W.business, value: business },
        { label: W.when, value: w.when },
        { label: W.browser, value: w.browser ?? W.noBrowser },
      ],
    },
    { kind: "paragraph", text: w.isYou ? W.knownYou : W.knownOther },
    { kind: "paragraph", text: w.isYou ? W.askYou : W.askOther(actor) },
    { kind: "button", label: W.button, href: w.link, showLink: false },
    { kind: "paragraph", text: W.linkDays },
  ];
  return kwazoEmail({
    to: w.to,
    subject: W.subject(business),
    preheader: w.isYou ? W.preheaderYou(line) : W.preheaderOther(actor, line),
    heading: W.heading,
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body,
    footer: W.footer(business).replace("KWAZO", BRAND),
    why: W.why(business),
  });
}

// The email to a business's owners about a change made in the console (Kd, 2026-12-04; rulings/2026-12-05-owner-alerts.md):
// who, what, when and the browser, then one button to KWAZO's own page, where that person is signed out everywhere.
// KWAZO's own letter (`kwazoEmail`), as the email before new Business Terms is.
import { OWNER_ALERT_WORDS, lowerFirst, ownerAlertSubject } from "@app/shared";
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
  /** "5 Dec 2026, 2:04 pm", in the business's own time. */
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
    {
      kind: "details",
      title: W.detailsTitle,
      rows: [
        { label: W.who, value: who },
        { label: W.what, value: line },
        { label: W.when, value: w.when },
        { label: W.browser, value: w.browser ?? W.noBrowser },
      ],
    },
    { kind: "paragraph", text: W.known },
    { kind: "paragraph", text: w.isYou ? W.youAsk : W.otherAsk(actor) },
    { kind: "button", label: w.isYou ? W.youButton : W.otherButton(actor), href: w.link, showLink: true },
    { kind: "paragraph", text: W.linkDays },
  ];
  return kwazoEmail({
    to: w.to,
    subject: ownerAlertSubject(business, w.isYou ? "you" : actor, line),
    preheader: `${who} ${lowerFirst(line)}.`,
    heading: W.heading(business),
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body,
    footer: W.footer(business).replace("KWAZO", BRAND),
    why: W.why(business),
  });
}

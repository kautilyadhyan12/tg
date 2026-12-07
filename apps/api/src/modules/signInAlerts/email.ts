// The email to an account signed in on a browser or phone it has never used (Kd, 2026-12-06;
// rulings/2026-12-06-new-sign-in-alert.md), written as the industry's new sign-in alerts are (Google's, Microsoft's,
// Netflix's, Zoho's): the sign-in's details, "If this was you, you don't need to do anything", and one button, Review
// activity, to KWAZO's own page, where it is answered Yes or No. KWAZO's own letter (`kwazoEmail`).
import { SIGN_IN_ALERT_WORDS, type SignInAlertMethod } from "@app/shared";
import type { EmailMessage } from "../../email/resend.js";
import { kwazoEmail } from "../../email/layout.js";

export interface SignInAlertEmailWords {
  to: string;
  /** The account's name, or null for none. */
  name: string | null;
  /** "6 Dec 2026 at 2:04 pm (India Standard Time)", in the account's own time zone, named. */
  when: string;
  device: string | null;
  method: SignInAlertMethod;
  /** A device told apart and new to the account (a browser, or the phone app with its own key), or the phone app with
   *  none, of which the email says only that it is the app. */
  newDevice: boolean;
  link: string;
}

/** A name as an email prints it: one line, no control characters. */
const oneLine = (s: string): string => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, 120);

export function signInAlertEmail(w: SignInAlertEmailWords): EmailMessage {
  const W = SIGN_IN_ALERT_WORDS;
  const firstName = w.name === null ? "" : (oneLine(w.name).split(" ")[0] ?? "");
  return kwazoEmail({
    to: w.to,
    subject: W.subject,
    preheader: w.device === null ? W.preheaderNoDevice : W.preheader(w.device),
    heading: W.heading,
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body: [
      { kind: "paragraph", text: W.noticed(w.newDevice) },
      {
        kind: "details",
        title: W.detailsTitle,
        rows: [
          { label: W.account, value: w.to },
          { label: W.when, value: w.when },
          { label: W.device, value: w.device ?? W.noDevice },
          { label: W.method, value: W.methods[w.method] },
        ],
      },
      { kind: "paragraph", text: W.known },
      { kind: "paragraph", text: W.ask },
      { kind: "button", label: W.button, href: w.link, showLink: false },
      { kind: "paragraph", text: W.linkDays },
    ],
    footer: W.footer(w.to),
    why: W.why,
  });
}

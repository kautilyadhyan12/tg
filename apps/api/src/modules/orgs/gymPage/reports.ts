// REPORT THIS PAGE (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12, at the click-through: "they should press a button that will
// report it and their reason"). A visitor picks what is wrong with a business's website and may add a few words. The page is
// the one the form was sent to, never an address anybody typed; nobody is asked who they are, and no address or device is kept
// with it. It is deleted WEBSITE_REPORT_KEEP_DAYS after it was sent (`privacy/purge.ts`).
// The report is kept for Kd's admin page (Reports), and emailed to the support address so he sees it the same day.
//
// The worst thing here: a report used to send somebody else's words to our inbox in bulk, or naming the wrong business. So the
// form passes the robot check the enquiry form passes, under its own limits; a page switched off or taken down takes none;
// and the email only quotes what was sent, as text.
import {
  tidyAnswer,
  REPORT_PAGE_WORDS,
  WEBSITE_REPORT_DETAILS_CHARS,
  WEBSITE_REPORT_REASON_WORDS,
  WEBSITE_REPORTED_WORDS,
  ENQUIRY_WORDS,
  type WebsiteReportRequest,
} from "@app/shared";
import type { EmailMessage } from "../../../email/resend.js";
import { BRAND, kwazoEmail, type EmailBlock } from "../../../email/layout.js";
import { OrgsError } from "../service.js";
import * as repo from "./repo.js";
import { livePage, type GymPageDeps } from "./service.js";

export interface ReportMail {
  send(message: EmailMessage): Promise<void>;
  /** Where reports are emailed: the support address; null where the server has none (a laptop). */
  to: string | null;
  /** The admin page, for the email's button. */
  adminLink: string;
}

export interface ReportGuard {
  /** False once this address has failed the robot check too often at this page (the reply is sent). */
  robotRoom: () => Promise<boolean>;
  robotFailed: () => Promise<void>;
  /** The page's own allowance, spent only by a report that passed the robot check and is about to be kept. */
  page: () => Promise<boolean>;
}

/** The email to the support address: the business, its page, what the visitor chose and wrote, quoted as text. */
export function websiteReportedEmail(w: { to: string; business: string; address: string; reason: WebsiteReportRequest["reason"]; details: string; adminLink: string }): EmailMessage {
  const business = w.business.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, 120) || "A business";
  const [first, ...rest] = WEBSITE_REPORTED_WORDS.lines(business, w.address, WEBSITE_REPORT_REASON_WORDS[w.reason]);
  const body: EmailBlock[] = [
    ...[first ?? "", ...rest].map((text): EmailBlock => ({ kind: "paragraph", text })),
    w.details === "" ? { kind: "paragraph", text: WEBSITE_REPORTED_WORDS.noDetails } : { kind: "details", title: "What they wrote", rows: [{ label: "Their words", value: w.details }] },
    { kind: "paragraph", text: WEBSITE_REPORTED_WORDS.admin },
    { kind: "button", label: "Open your admin page", href: w.adminLink, showLink: true },
  ];
  return kwazoEmail({
    to: w.to,
    subject: WEBSITE_REPORTED_WORDS.subject(business),
    preheader: first ?? "",
    heading: WEBSITE_REPORTED_WORDS.subject(business),
    greeting: null,
    body,
    footer: `Sent by ${BRAND} to its support address.`,
    why: `You're receiving this because a visitor used Report this page on a website ${BRAND} hosts.`,
  });
}

/** A report of a page visitors see: kept, then emailed. "received" for one kept, or for a robot's (which keeps nothing);
 *  null once the guard has answered. */
export async function reportWebsite(
  deps: Pick<GymPageDeps, "sql" | "robotCheck" | "log" | "pageAddress">,
  mail: ReportMail,
  slug: string,
  body: WebsiteReportRequest,
  guard: ReportGuard,
): Promise<"received" | null> {
  if (!(await guard.robotRoom())) return null;
  // The field no person sees: filled, it was a robot, and nothing is kept; it is thanked as anybody is.
  if ((body.trap ?? "").trim() !== "") {
    await guard.robotFailed();
    return "received";
  }
  const checked = await deps.robotCheck.verify(body.robotToken, "enquiry");
  if (checked === "unavailable") throw new OrgsError(503, "robot_check_unavailable", ENQUIRY_WORDS.robot_unavailable);
  if (checked === "failed") {
    await guard.robotFailed();
    throw new OrgsError(400, "robot_check_failed", ENQUIRY_WORDS.robot);
  }
  const page = await livePage(deps.sql, slug);
  if (page === null) throw new OrgsError(404, "page_not_found", ENQUIRY_WORDS.not_found);
  if (!(await guard.page())) throw new OrgsError(429, "page_busy", REPORT_PAGE_WORDS.pageBusy);
  const details = tidyAnswer(body.details ?? "").slice(0, WEBSITE_REPORT_DETAILS_CHARS);
  await repo.insertReport(deps.sql, page.gymId, body.reason, details);
  if (mail.to !== null) {
    try {
      await mail.send(websiteReportedEmail({ to: mail.to, business: page.name, address: deps.pageAddress(slug), reason: body.reason, details, adminLink: mail.adminLink }));
    } catch (err) {
      // Kept all the same: the admin page lists it. Which business, never the words.
      deps.log.warn({ event: "gym_page.report_email_failed", gymId: page.gymId, errName: err instanceof Error ? err.name : typeof err }, "a report's email did not go");
    }
  }
  return "received";
}

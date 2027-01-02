// TAKE THIS WEBSITE DOWN (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`): a complaint about a
// business's website is acted on from the admin page in a minute, before any server company's deadline. Taken down, the
// website answers "Page not available" to everybody and Google drops it, whatever the business saves or publishes, until
// Kd puts it back. Its owners are emailed once, by the press that took it down.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import {
  ADMIN_PAGES_LISTED,
  ADMIN_REPORTS_LISTED,
  legalDayText,
  websiteReportReasonSchema,
  type AdminReportsResponse,
  WEBSITE_TAKEN_DOWN_WORDS,
  type AdminPage,
  type AdminPagesResponse,
  type AdminTakeDownResponse,
} from "@app/shared";
import type { EmailMessage } from "../../email/resend.js";
import { BRAND, kwazoEmail } from "../../email/layout.js";
import { dayInTz } from "../gamification/streak.js";
import { ownersToTell } from "../orgs/businessTerms/repo.js";
import * as repo from "./websitesRepo.js";

export interface TakeDownEmailSender {
  send(message: EmailMessage): Promise<void>;
}

export interface WebsitesDeps {
  sql: Sql;
  log: FastifyBaseLogger;
  email: TakeDownEmailSender;
  /** A website's own address. */
  address: (slug: string) => string;
  now: () => Date;
}

/** A slug as an address names it: the last part of the path, before anything after a "?" or a "#". */
const SLUG = /^[a-z0-9-]{1,100}$/;
export function slugIn(typed: string): string | null {
  const path = typed.trim().toLowerCase().split(/[?#]/)[0] ?? "";
  const last = path.split("/").filter((part) => part !== "").at(-1) ?? "";
  return SLUG.test(last) ? last : null;
}

/** A name searched for as LIKE reads it: its own signs taken as themselves. */
const likePattern = (typed: string): string => `%${typed.trim().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

function pageOf(row: repo.WebsiteRow, address: (slug: string) => string): AdminPage {
  const status = row.taken_down_at !== null ? "taken_down" : row.shown && row.open && row.live_plan ? "live" : "not_live";
  return { gymId: row.gym_id, name: row.name, city: row.city, address: address(row.slug), status, takenDownAt: row.taken_down_at?.toISOString() ?? null };
}

/** The websites matching what was typed; nothing typed, those changed most recently. */
export async function findWebsites(deps: Pick<WebsitesDeps, "sql" | "address">, typed: string): Promise<AdminPagesResponse> {
  const rows =
    typed.trim() === ""
      ? await repo.recentWebsites(deps.sql, ADMIN_PAGES_LISTED + 1)
      : await repo.findWebsites(deps.sql, slugIn(typed), likePattern(typed), ADMIN_PAGES_LISTED + 1);
  return { pages: rows.slice(0, ADMIN_PAGES_LISTED).map((row) => pageOf(row, deps.address)), more: rows.length > ADMIN_PAGES_LISTED };
}

/** Reports still to look at, the newest first, each with its business's website as the list shows it. */
export async function openReports(deps: Pick<WebsitesDeps, "sql" | "address">): Promise<AdminReportsResponse> {
  const rows = await repo.openReports(deps.sql, ADMIN_REPORTS_LISTED + 1);
  return {
    reports: rows.slice(0, ADMIN_REPORTS_LISTED).map((row) => ({
      id: row.report_id,
      page: pageOf(row, deps.address),
      reason: websiteReportReasonSchema.parse(row.reason),
      details: row.details,
      at: row.reported_at.toISOString(),
    })),
    more: rows.length > ADMIN_REPORTS_LISTED,
  };
}

/** A report marked done; one done already is left as it is. */
export async function reportDone(deps: Pick<WebsitesDeps, "sql" | "log">, adminId: string, reportId: string): Promise<{ done: true }> {
  if (await repo.markReportDone(deps.sql, reportId, adminId)) deps.log.info({ event: "admin.website_report_done", reportId }, "a website report was marked done");
  return { done: true };
}

/** The email to one owner: KWAZO's own letter, naming the business and the day in its own time zone. */
export function takeDownEmail(w: { to: string; ownerName: string | null; business: string; day: string }): EmailMessage {
  const business = w.business.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, 120) || "your business";
  const firstName = w.ownerName === null ? "" : (w.ownerName.trim().split(/\s+/)[0] ?? "");
  const [first, ...rest] = WEBSITE_TAKEN_DOWN_WORDS.emailLines(business, legalDayText(w.day));
  return kwazoEmail({
    to: w.to,
    subject: WEBSITE_TAKEN_DOWN_WORDS.emailSubject,
    preheader: first ?? "",
    heading: WEBSITE_TAKEN_DOWN_WORDS.emailSubject,
    greeting: firstName === "" ? null : `Hi ${firstName},`,
    body: [first ?? "", ...rest].map((text) => ({ kind: "paragraph", text })),
    footer: `Sent by ${BRAND} to the owners of ${business}.`,
    why: `You're receiving this because you're an owner of ${business} on ${BRAND}.`,
  });
}

/** Takes the website down and emails its owners; a website already down is left as it is and nobody is emailed again.
 *  Null where the business has no website. */
export async function takeDown(deps: WebsitesDeps, adminId: string, gymId: string): Promise<AdminTakeDownResponse | null> {
  const now = deps.now();
  const took = await repo.takeDown(deps.sql, gymId, adminId, now);
  const row = await repo.websiteOf(deps.sql, gymId);
  if (row === null) return null;
  if (!took) return { page: pageOf(row, deps.address), took: false, owners: 0, emailed: 0 };
  const owners = await ownersToTell(deps.sql, gymId);
  const day = dayInTz(row.taken_down_at ?? now, row.timezone);
  let emailed = 0;
  for (const owner of owners) {
    try {
      await deps.email.send({
        ...takeDownEmail({ to: owner.email, ownerName: owner.name, business: row.name, day }),
        // The same email is never sent twice for one take-down, whatever the provider answered.
        idempotencyKey: `website-taken-down:${gymId}:${String((row.taken_down_at ?? now).getTime())}:${owner.id}`,
      });
      emailed += 1;
    } catch (err) {
      // Which owner, by account; never their address.
      deps.log.warn({ event: "admin.website_taken_down.email_failed", gymId, ownerId: owner.id, errName: err instanceof Error ? err.name : typeof err }, "the email to an owner did not go");
    }
  }
  deps.log.info({ event: "admin.website_taken_down", gymId, owners: owners.length, emailed }, "a business website was taken down");
  return { page: pageOf(row, deps.address), took: true, owners: owners.length, emailed };
}

/** Puts the website back; one not taken down is left as it is. Null where the business has no website. */
export async function putBack(deps: Pick<WebsitesDeps, "sql" | "address" | "log">, adminId: string, gymId: string): Promise<{ page: AdminPage } | null> {
  const put = await repo.putBack(deps.sql, gymId, adminId);
  const row = await repo.websiteOf(deps.sql, gymId);
  if (row === null) return null;
  if (put) deps.log.info({ event: "admin.website_put_back", gymId }, "a business website was put back online");
  return { page: pageOf(row, deps.address) };
}

/** The email's two senders: Resend's, and the laptop's, which says so in the log and sends nothing. */
export function createResendTakeDownEmailSender(transport: { send(message: EmailMessage): Promise<unknown> }): TakeDownEmailSender {
  return {
    send: async (message) => {
      await transport.send(message);
    },
  };
}

/** `what`: the letter, as the log names it; one sender serves every letter KWAZO writes from the admin page. */
export function createDevTakeDownEmailSender(log: FastifyBaseLogger, production: boolean, what = "website_taken_down"): TakeDownEmailSender {
  if (production) throw new Error("the dev email sender must never be constructed in production");
  return {
    send: (message) => {
      log.info({ event: `email.${what}.dev`, subject: message.subject }, "DEV ONLY — an email KWAZO would send (no RESEND_API_KEY set)");
      return Promise.resolve();
    },
  };
}

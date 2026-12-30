// KD CLOSES A BUSINESS (ROADMAP Stage 2 item 14b; Kd, 2026-12-30, rulings/2026-12-30-14b.md), and opens it again. While it is
// closed its staff read one page, its members no longer see it, and nobody is charged for it, by us or through us; nothing of it is
// deleted. The Business Terms (8.3) promise its owners are told, so the reason is picked from these, never typed.
import { z } from "zod";
import { LEGAL_FACTS } from "./legal.js";

export const CLOSE_REASONS = ["fraud", "second_trial", "messages", "illegal", "terms"] as const;
export const closeReasonSchema = z.enum(CLOSE_REASONS);
export type CloseReason = z.infer<typeof closeReasonSchema>;

/** Each reason as Kd's page lists it. */
export const CLOSE_REASON_LABELS: Record<CloseReason, string> = {
  fraud: "Suspected fraud",
  second_trial: "A second free trial",
  messages: "Unwanted messages",
  illegal: "Illegal activity",
  terms: "Breaking the Business Terms",
};

/** Each reason as it ends "closed … for …". */
const CLOSED_FOR: Record<CloseReason, string> = {
  fraud: "suspected fraud",
  second_trial: "using a second free trial",
  messages: "sending messages that people did not ask for",
  illegal: "illegal activity",
  terms: "breaking the Business Terms",
};

/** The most Kd can write for himself beside a closing. */
export const CLOSE_NOTE_MOST = 300;

const support = LEGAL_FACTS.supportEmail;
const WRITE = support === null ? "" : ` If you think this is a mistake, or want a copy of your data, write to ${support}.`;

/** The refusal a closed business's staff read on any of its addresses. */
export const BUSINESS_CLOSED_MESSAGE = `KWAZO has closed this business.${support === null ? "" : ` To ask why, write to ${support}.`}`;

/** What a closed business's staff read in its console. `reason` is null for one closed before the reasons were kept. */
export const orgClosureResponseSchema = z.object({ closedAt: z.iso.datetime(), reason: closeReasonSchema.nullable() }).strict();
export type OrgClosureResponse = z.infer<typeof orgClosureResponseSchema>;

/** `day`: the day it was closed, in words. */
export const CLOSED_PAGE = {
  title: (business: string): string => `${business} is closed`,
  why: (w: { day: string; reason: CloseReason | null }): string => `KWAZO closed it on ${w.day}${w.reason === null ? "" : ` for ${CLOSED_FOR[w.reason]}`}.`,
  lines: [
    "You can't use its console, its website is offline, and its members no longer see it in the app.",
    "KWAZO charges neither you nor your members while it is closed.",
    `Nothing has been deleted.${WRITE}`,
  ],
} as const;

/** The one email to each of its owners. */
export const BUSINESS_CLOSED_EMAIL = {
  subject: (business: string): string => `KWAZO has closed ${business}`,
  lines: (w: { business: string; day: string; reason: CloseReason }): string[] => [
    `KWAZO closed ${w.business} on ${w.day} for ${CLOSED_FOR[w.reason]}. You and your staff can't use its console, its website is offline, and its members no longer see it in the app.`,
    "KWAZO charges neither you nor your members while it is closed.",
    `Nothing has been deleted.${WRITE}`,
  ],
} as const;

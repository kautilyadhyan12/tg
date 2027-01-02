// KD BLOCKS A PERSON (ROADMAP Stage 2 item 14e; Kd, 2026-12-29, rulings/2026-12-29-14e.md). Somebody abusive is signed out
// everywhere and let in by no way of signing in until Kd unblocks them on the admin page. The Terms (1.4 and 10.3) promise
// the reason, so it is picked from these and shown to the person, once they have proved the address, and emailed to them once.
import { z } from "zod";
import { LEGAL_FACTS } from "./legal.js";

export const BLOCK_REASONS = ["abuse", "nudity", "spam", "illegal", "terms"] as const;
export const blockReasonSchema = z.enum(BLOCK_REASONS);
export type BlockReason = z.infer<typeof blockReasonSchema>;

/** Each reason as Kd's page lists it. */
export const BLOCK_REASON_LABELS: Record<BlockReason, string> = {
  abuse: "Abuse or harassment",
  nudity: "Nudity or sexual content",
  spam: "Spam or a fake account",
  illegal: "Illegal activity",
  terms: "Breaking the Terms of Use",
};

/** Each reason as it ends "blocked for …". */
const BLOCKED_FOR: Record<BlockReason, string> = {
  abuse: "abuse or harassment",
  nudity: "nudity or sexual content",
  spam: "spam or being a fake account",
  illegal: "illegal activity",
  terms: "breaking the Terms of Use",
};

/** The most Kd can write for himself beside a block. */
export const BLOCK_NOTE_MOST = 300;

/** The refusal's name, at a sign-in (403) and where a phone or browser renews one that a block ended (401). */
export const ACCOUNT_BLOCKED = "account_blocked";

const MISTAKE = "If you think this is a mistake, write to";
const support = LEGAL_FACTS.supportEmail;

/** What the blocked person reads, on the phone and on the website. The address starts a line of its own on the phone, which would
 *  otherwise cut it in two at a dot; a web page reads the new line as a space. */
export const accountBlockedWords = (reason: BlockReason): string =>
  `Your account is blocked for ${BLOCKED_FOR[reason]}.${support === null ? "" : ` ${MISTAKE}\n${support}`}`;

/** Why Google's sign-in was refused on the website, asked for once with the word the server put in the page's address: nobody can
 *  make a link that says it. */
export const googleRefusedRequestSchema = z.object({ why: z.string().regex(/^[0-9a-f]{64}$/) }).strict();
export const googleRefusedResponseSchema = z.object({ message: z.string() }).strict();

/** The one email, by the press that blocked them. `day`: the day of the block in words; `store`: where a KWAZO Pro they
 *  still pay for is cancelled, since a block does not stop it. Deleting the account needs no sign-in, so it is still theirs
 *  to do: the last line links to that page. */
export const PERSON_BLOCKED_EMAIL = {
  subject: "Your KWAZO account is blocked",
  lines: (w: { reason: BlockReason; day: string; store: string | null }): string[] => [
    `Your KWAZO account was blocked on ${w.day} for ${BLOCKED_FOR[w.reason]}. You're signed out, and you can't sign in while it is blocked.`,
    ...(w.store === null ? [] : [`You still pay for KWAZO Pro on ${w.store}. To stop paying, cancel it there.`]),
    ...(support === null ? [] : [`${MISTAKE} ${support}.`]),
  ],
  deleteLine: "You can still delete your account and its information.",
  deleteLabel: "Delete your account",
} as const;

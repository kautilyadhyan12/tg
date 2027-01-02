// The free trial codes on the admin page (ROADMAP Stage 2 item 14d; Kd, 2026-12-29): a longer first free trial for a new
// business, typed on the website where it chooses its plan, and a second free trial for one owner (Stage 3 item 2e-i), which a
// command made before. A code is shown in the list until it is used or cancelled, or its last day has passed (Kd, 2026-12-29). Codes
// are for businesses only, never for a person.
import type { Sql } from "postgres";
import {
  ADMIN_CODES_PAGE,
  ADMIN_TRIAL_DAYS_MOST,
  type AdminCode,
  type AdminCodesResponse,
  type AdminMakeCodesRequest,
  type AdminMakeCodesResponse,
  type AdminSecondTrialRequest,
  type AdminSecondTrialResponse,
} from "@app/shared";
import { firstLettersOf, hasConfirmedAccount, makeSecondTrialCode, showSecondTrialCode, type TrialCodeHash } from "../orgs/secondTrialCode.js";
import type { CodeBox } from "./codeBox.js";
import { cursorOf, parseCursor } from "./cursor.js";
import { AdminRefusal } from "./refusal.js";
import * as repo from "./trialCodesRepo.js";

export interface CodesDeps {
  sql: Sql;
  now: () => Date;
  box: CodeBox;
  hash: TrialCodeHash;
}

/** A new code, as it is kept: its hash, and itself locked. */
function newCode(deps: CodesDeps): { code: string; hash: string; locked: string } {
  const code = makeSecondTrialCode();
  const hash = deps.hash(code);
  return { code, hash, locked: deps.box.lock(code, hash) };
}

/** The codes a press has made already, for that press sent again after its answer was lost: only where they are what is asked for
 *  now (`same`, and as many), else the page would say of them what is true of others. */
async function madeBefore(
  deps: CodesDeps,
  asked: { pressId: string; email: string | null; count: number; note: string },
  same: (row: repo.PressCode) => boolean,
): Promise<{ codes: string[]; usableUntil: string }> {
  const kept = await repo.codesOfPress(deps.sql, asked.pressId, asked.email);
  const rows = kept.length === asked.count && kept.every((row) => row.note === asked.note && same(row)) ? kept : [];
  const codes = rows.flatMap((row) => {
    const code = row.code_locked === null ? null : deps.box.open(row.code_locked, row.code_hash);
    return code === null ? [] : [showSecondTrialCode(code)];
  });
  const [first] = rows;
  if (first === undefined || codes.length !== rows.length) {
    throw new AdminRefusal(409, "codes_already_made", "Those codes were made already. They are in your list of codes.");
  }
  return { codes, usableUntil: first.expires_at.toISOString() };
}

export async function makeCodes(deps: CodesDeps, adminId: string, body: Omit<AdminMakeCodesRequest, "zone"> & { zone: string }): Promise<AdminMakeCodesResponse> {
  const end = await repo.endOfDay(deps.sql, { day: body.lastDay, zone: body.zone, daysMost: ADMIN_TRIAL_DAYS_MOST, now: deps.now() });
  if (!end.allowed) throw new AdminRefusal(409, "day_not_allowed", `Pick a last day to use the codes from today to ${String(ADMIN_TRIAL_DAYS_MOST)} days ahead. No codes were made.`);
  const codes = Array.from({ length: body.count }, () => newCode(deps));
  const kept = await repo.saveCodes(deps.sql, {
    adminId,
    pressId: body.pressId,
    days: body.days,
    note: body.note,
    expiresAt: end.at,
    codes,
  });
  if (!kept) {
    return await madeBefore(deps, { ...body, email: null }, (row) => row.trial_days === body.days && row.expires_at.getTime() === end.at.getTime());
  }
  return { codes: codes.map((c) => showSecondTrialCode(c.code)), usableUntil: end.at.toISOString() };
}

export async function makeSecondTrial(deps: CodesDeps, adminId: string, body: AdminSecondTrialRequest): Promise<AdminSecondTrialResponse> {
  const { code, hash, locked } = newCode(deps);
  const hasAccount = await hasConfirmedAccount(deps.sql, body.email);
  const until = await repo.saveSecond(deps.sql, { adminId, ...body, codeHash: hash, codeLocked: locked });
  if (until !== null) return { code: showSecondTrialCode(code), usableUntil: until.toISOString(), hasAccount };
  const before = await madeBefore(deps, { ...body, count: 1 }, (row) => row.for_email);
  return { code: before.codes[0] ?? "", usableUntil: before.usableUntil, hasAccount };
}

function codeOf(row: repo.CodeRow, box: CodeBox, now: Date): AdminCode {
  const code = row.code_locked === null ? null : box.open(row.code_locked, row.code_hash);
  const inDate = row.expires_at.getTime() > now.getTime();
  const state = row.used_at !== null ? "used" : row.cancelled_at !== null ? "cancelled" : !inDate ? "too_late" : row.code_locked !== null && code === null ? "lost" : "unused";
  return {
    id: row.id,
    code: state !== "unused" || code === null ? null : showSecondTrialCode(code),
    firstLetters: row.first_letters ?? (code === null ? null : firstLettersOf(code)),
    days: row.trial_days,
    note: row.note,
    madeAt: row.created_at.toISOString(),
    usableUntil: row.expires_at.toISOString(),
    state,
    used: row.used_at === null ? null : { business: row.business, at: row.used_at.toISOString() },
  };
}

export async function listCodes(deps: CodesDeps, after: string | undefined): Promise<AdminCodesResponse> {
  const rows = await repo.listCodes(deps.sql, { only: null, after: parseCursor(after), limit: ADMIN_CODES_PAGE + 1 });
  const page = rows.slice(0, ADMIN_CODES_PAGE);
  const last = page[page.length - 1];
  const now = deps.now();
  return { codes: page.map((row) => codeOf(row, deps.box, now)), next: rows.length > ADMIN_CODES_PAGE && last !== undefined ? cursorOf(last) : null };
}

/** Cancels a code nobody has used; one cancelled already is left as it is. */
export async function cancelCode(deps: CodesDeps, adminId: string, id: string): Promise<AdminCode> {
  const now = deps.now();
  const one = async () => (await repo.listCodes(deps.sql, { only: id, after: null, limit: 1 }))[0];
  const before = await one();
  const code = before === undefined || before.code_locked === null ? null : deps.box.open(before.code_locked, before.code_hash);
  const did = await repo.cancelCode(deps.sql, { id, adminId, firstLetters: code === null ? null : firstLettersOf(code), now });
  const row = await one();
  if (row === undefined) throw new AdminRefusal(404, "not_found", "Code not found");
  if (!did && row.used_at !== null) throw new AdminRefusal(409, "code_used", `This code was used already${row.business === null ? "" : ` by ${row.business}`}, so it can't be cancelled.`);
  return codeOf(row, deps.box, now);
}

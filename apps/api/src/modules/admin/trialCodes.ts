// The free trial codes on the admin page (ROADMAP Stage 2 item 14d; Kd, 2026-12-29): a longer first free trial for a new
// business, typed on the website where it chooses its plan, and a second free trial for one owner (Stage 3 item 2e-i), which a
// command made before. A code is shown once, on the press that makes it. Codes are for businesses only, never for a person.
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
import { sha256Hex } from "../auth/tokens.js";
import { firstLettersOf, makeSecondTrialCode, showSecondTrialCode } from "../orgs/secondTrialCode.js";
import { cursorOf, parseCursor } from "./cursor.js";
import { AdminRefusal } from "./refusal.js";
import * as repo from "./trialCodesRepo.js";

export interface CodesDeps {
  sql: Sql;
  now: () => Date;
}

const madeAlready = () =>
  new AdminRefusal(409, "codes_already_made", "Those codes were made already, and a code can't be shown twice. Cancel them in the list below and make new ones.");

export async function makeCodes(deps: CodesDeps, adminId: string, body: Omit<AdminMakeCodesRequest, "zone"> & { zone: string }): Promise<AdminMakeCodesResponse> {
  const end = await repo.endOfDay(deps.sql, { day: body.lastDay, zone: body.zone, daysMost: ADMIN_TRIAL_DAYS_MOST, now: deps.now() });
  if (!end.allowed) throw new AdminRefusal(409, "day_not_allowed", `Pick a last day to use the codes from today to ${String(ADMIN_TRIAL_DAYS_MOST)} days ahead. No codes were made.`);
  const codes = Array.from({ length: body.count }, () => makeSecondTrialCode());
  const kept = await repo.saveCodes(deps.sql, {
    adminId,
    pressId: body.pressId,
    days: body.days,
    note: body.note,
    expiresAt: end.at,
    codes: codes.map((code) => ({ hash: sha256Hex(code), firstLetters: firstLettersOf(code) })),
  });
  if (!kept) throw madeAlready();
  return { codes: codes.map(showSecondTrialCode), usableUntil: end.at.toISOString() };
}

export async function makeSecondTrial(deps: CodesDeps, adminId: string, body: AdminSecondTrialRequest): Promise<AdminSecondTrialResponse> {
  const code = makeSecondTrialCode();
  const saved = await repo.saveSecond(deps.sql, { adminId, ...body, codeHash: sha256Hex(code), firstLetters: firstLettersOf(code) });
  if (saved === null) throw madeAlready();
  return { code: showSecondTrialCode(code), usableUntil: saved.expiresAt.toISOString(), hasAccount: saved.hasAccount };
}

function codeOf(row: repo.CodeRow, now: Date): AdminCode {
  return {
    id: row.id,
    firstLetters: row.first_letters,
    days: row.trial_days,
    note: row.note,
    madeAt: row.created_at.toISOString(),
    usableUntil: row.expires_at.toISOString(),
    state: row.used_at !== null ? "used" : row.cancelled_at !== null ? "cancelled" : row.expires_at.getTime() <= now.getTime() ? "too_late" : "unused",
    used: row.used_at === null ? null : { business: row.business, at: row.used_at.toISOString() },
  };
}

export async function listCodes(deps: CodesDeps, after: string | undefined): Promise<AdminCodesResponse> {
  const rows = await repo.listCodes(deps.sql, { only: null, after: parseCursor(after), limit: ADMIN_CODES_PAGE + 1 });
  const page = rows.slice(0, ADMIN_CODES_PAGE);
  const last = page[page.length - 1];
  const now = deps.now();
  return { codes: page.map((row) => codeOf(row, now)), next: rows.length > ADMIN_CODES_PAGE && last !== undefined ? cursorOf(last) : null };
}

/** Cancels a code nobody has used; one cancelled already is left as it is. */
export async function cancelCode(deps: CodesDeps, adminId: string, id: string): Promise<AdminCode> {
  const now = deps.now();
  const did = await repo.cancelCode(deps.sql, { id, adminId, now });
  const row = (await repo.listCodes(deps.sql, { only: id, after: null, limit: 1 }))[0];
  if (row === undefined) throw new AdminRefusal(404, "not_found", "Code not found");
  if (!did && row.used_at !== null) throw new AdminRefusal(409, "code_used", `This code was used already${row.business === null ? "" : ` by ${row.business}`}, so it can't be cancelled.`);
  return codeOf(row, now);
}

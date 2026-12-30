// KD CLOSES A BUSINESS, in the database (ROADMAP Stage 2 item 14b). A closing is one step under the business's own row, the lock
// every write to it and every payment of its plan takes: one landing at this instant is seen here, or finds it closed.
import type { Sql } from "postgres";
import { closeReasonSchema, type CloseReason } from "@app/shared";
import { closePlan } from "../billing/closureRepo.js";
import { PLAN_CHANGE_STALE_MS, type PayProvider } from "../billing/repo.js";
import { ownersToTell } from "../orgs/businessTerms/repo.js";
import { insertAudit, lockOrgRow, restoreGymIn } from "../orgs/repo.js";

export type CloseOutcome =
  | { kind: "closed"; closureId: string; hadPlan: boolean; windows: { provider: PayProvider; ref: string }[] }
  /** `closureId` null: closed before closings were kept, so there is no reason to email. */
  | { kind: "already"; closureId: string | null }
  /** Its owner's change of size is with the payment company this minute: closed now, it would be charged after the closing. */
  | { kind: "plan_changing" }
  | { kind: "not_found" };

/** The business chosen and no other. Of two presses at once one closes it, and the other finds that closing. */
export async function closeBusiness(
  sql: Sql,
  input: { gymId: string; adminId: string; reason: CloseReason; note: string; now: Date },
): Promise<CloseOutcome> {
  return await sql.begin(async (tx): Promise<CloseOutcome> => {
    await lockOrgRow(tx, input.gymId);
    const gym = (await tx<{ open: boolean }[]>`SELECT status = 'active' AS open FROM gyms WHERE id = ${input.gymId}`)[0];
    if (gym === undefined) return { kind: "not_found" };
    if (!gym.open) {
      const live = await tx<{ id: string }[]>`SELECT id FROM admin_closures WHERE gym_id = ${input.gymId} AND opened_at IS NULL`;
      return { kind: "already", closureId: live[0]?.id ?? null };
    }
    // Every writer of these rows holds this lock: once closed, no other begins.
    const changing = await tx`
      SELECT 1 FROM billing_plan_changes
      WHERE gym_id = ${input.gymId} AND state = 'pending' AND created_at >= ${new Date(input.now.getTime() - PLAN_CHANGE_STALE_MS)}`;
    if (changing.length > 0) return { kind: "plan_changing" };
    await tx`UPDATE gyms SET status = 'archived', archived_at = ${input.now} WHERE id = ${input.gymId}`;
    const plan = await closePlan(tx, input.gymId);
    const rows = await tx<{ id: string }[]>`
      INSERT INTO admin_closures (gym_id, reason, note, closed_at, stopped_subscription_id)
      VALUES (${input.gymId}, ${input.reason}, ${input.note}, ${input.now}, ${plan.stoppedRowId})
      RETURNING id`;
    const closureId = rows[0]?.id;
    if (closureId === undefined) throw new Error("the closing's insert returned no row");
    // The reason and Kd's note stay in `admin_closures`. An `admin.` note is on no staff member's activity.
    await insertAudit(tx, { actorUserId: input.adminId, gymId: input.gymId, action: "admin.business_closed", targetType: "gym", targetId: input.gymId, meta: { closure: closureId } });
    return { kind: "closed", closureId, hadPlan: plan.stoppedRowId !== null, windows: plan.windows };
  });
}

/** Opens it again; refused where its owner has deleted their account, so that nothing is opened with nobody to run it. */
export async function openBusiness(sql: Sql, input: { gymId: string; adminId: string }): Promise<"opened" | "already" | "owner_gone" | "not_found"> {
  return await sql.begin(async (tx) => {
    const done = await restoreGymIn(tx, { gymId: input.gymId, actorUserId: input.adminId, via: "admin", action: "admin.business_opened" });
    return done.kind === "restored" ? "opened" : done.kind === "not_archived" ? "already" : done.kind;
  });
}

export interface OwnerToTell {
  id: string;
  email: string;
  name: string | null;
  business: string;
  reason: CloseReason;
  /** The day it was closed, the business's own. */
  day: string;
}

/** Emails each owner about the closing, by `send`, unless it has reached them already: only at an address they have proved. The
 *  closing's row is held while they go, so two presses at once send one each, and an email that did not go is left to be sent
 *  again. How many owners can be emailed, and how many it has reached. */
export async function tellOwners(sql: Sql, closureId: string, now: () => Date, send: (to: OwnerToTell) => Promise<boolean>): Promise<{ owners: number; emailed: number }> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ gym_id: string; business: string; reason: string; day: string; told: string[] }[]>`
      SELECT c.gym_id, g.name AS business, c.reason, (c.closed_at AT TIME ZONE g.timezone)::date::text AS day, c.told_user_ids AS told
      FROM admin_closures c JOIN gyms g ON g.id = c.gym_id
      WHERE c.id = ${closureId} AND c.opened_at IS NULL
      FOR UPDATE OF c`;
    const closure = rows[0];
    if (closure === undefined) return { owners: 0, emailed: 0 };
    const owners = await ownersToTell(tx, closure.gym_id);
    const told = new Set(closure.told);
    for (const owner of owners) {
      if (told.has(owner.id)) continue;
      if (await send({ ...owner, business: closure.business, reason: closeReasonSchema.parse(closure.reason), day: closure.day })) told.add(owner.id);
    }
    const emailed = owners.filter((o) => told.has(o.id)).length;
    const all = owners.length > 0 && emailed === owners.length;
    await tx`
      UPDATE admin_closures SET told_user_ids = ${[...told]}::uuid[], told_at = CASE WHEN ${all} THEN COALESCE(told_at, ${now()}) END
      WHERE id = ${closureId}`;
    return { owners: owners.length, emailed };
  });
}

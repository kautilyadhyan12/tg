// Who taught a class, and whether it took place, said once it has started (spec Part 3 §19; ROADMAP Stage 2 item 32b-i).
//
// The timetable never changes a class that has started (`dayRule.ts`). This is the one thing that does, and only these three
// facts of it: its coach, whether it took place, and who said so. What was recorded before is kept in the note each change
// leaves. All of a request's classes change, or none.
import type { Sql, TransactionSql } from "postgres";
import { CLASS_BOOKINGS_ENDING_SHOWN, type ClassBookingsEnding, type CorrectTaughtRequest } from "@app/shared";
import { insertAudit, lockOrgRow } from "../repo.js";
import { isTeacher } from "../staffHours/workRepo.js";
import { endClassBookings } from "./bookingChanges.js";
import { endingCounts, endingPeople } from "./bookingsRepo.js";
import { endingPerson } from "./service.js";

export type TaughtOutcome =
  | { kind: "ok"; changed: number }
  | { kind: "refuse"; word: "class_gone" | "class_changed" | "class_not_started" | "class_cancelled" | "coach_not_here" }
  /** People are booked on classes that are said not to have taken place, and the request did not confirm them. */
  | { kind: "has_bookings"; ending: ClassBookingsEnding };

interface Held {
  id: string;
  name: string;
  day: string;
  coach: string | null;
  coveredFor: string | null;
  held: boolean;
  confirmed: boolean;
  /** Who attended is left unmarked. */
  left: boolean;
  started: boolean;
}

async function holdClasses(tx: TransactionSql, gymId: string, ids: readonly string[], now: Date): Promise<Held[]> {
  const rows = await tx<{ id: string; name: string; day: string; coach: string | null; covered_for: string | null; held: boolean; confirmed: boolean; attendance_left: boolean; started: boolean }[]>`
    SELECT x.id, t.name, x.local_date::text AS day, x.coach_user_id AS coach, x.covered_for_user_id AS covered_for, x.status = 'scheduled' AS held,
           x.confirmed_at IS NOT NULL AS confirmed, x.attendance_left, x.starts_at <= ${now} AS started
    FROM gym_class_sessions x JOIN gym_class_types t ON t.id = x.class_type_id AND t.gym_id = x.gym_id AND NOT t.open_gym
    WHERE x.gym_id = ${gymId} AND x.id = ANY(${[...ids]}::uuid[])
    ORDER BY x.id FOR UPDATE OF x`;
  return rows.map((r) => ({ id: r.id, name: r.name, day: r.day, coach: r.coach, coveredFor: r.covered_for, held: r.held, confirmed: r.confirmed, left: r.attendance_left, started: r.started }));
}

/** How a class stands once it is said. */
function becomes(c: Held, taught: CorrectTaughtRequest["taught"]): Pick<Held, "coach" | "coveredFor" | "held" | "confirmed" | "left"> {
  const as = { coach: c.coach, coveredFor: c.coveredFor, held: c.held, confirmed: true, left: c.left };
  switch (taught.by) {
    case "coach": {
      const first = c.coveredFor ?? c.coach;
      return { ...as, coach: taught.userId, coveredFor: first === taught.userId ? null : first, held: true };
    }
    case "nobody":
      return { ...as, coach: null, coveredFor: null, held: true };
    case "held":
      return { ...as, held: true };
    case "not_held":
      return { ...as, held: false };
    case "unmarked":
      return { ...as, confirmed: c.confirmed, left: true };
    default: {
      const never: never = taught;
      throw new Error(`unhandled correction: ${String(never)}`);
    }
  }
}

const NOTES = {
  coach: "org.class_coach_recorded",
  nobody: "org.class_no_coach_recorded",
  held: "org.class_took_place",
  not_held: "org.class_not_held",
  unmarked: "org.class_left_unmarked",
} as const;

export async function correctTaught(sql: Sql, input: { gymId: string; actorUserId: string; now: Date; ask: CorrectTaughtRequest }): Promise<TaughtOutcome> {
  const { gymId, now } = input;
  const { classes, taught } = input.ask;
  return await sql.begin(async (tx): Promise<TaughtOutcome> => {
    await lockOrgRow(tx, gymId);
    const held = await holdClasses(tx, gymId, classes.map((c) => c.id), now);
    if (held.length !== classes.length) return { kind: "refuse", word: "class_gone" };
    if (held.some((c) => !c.started)) return { kind: "refuse", word: "class_not_started" };
    if (held.some((c) => !c.held && !c.confirmed)) return { kind: "refuse", word: "class_cancelled" };
    // The same press again finds each class already so, and changes nothing.
    const todo = held.filter((c) => {
      const next = becomes(c, taught);
      return c.coach !== next.coach || c.held !== next.held || c.confirmed !== next.confirmed || c.left !== next.left;
    });
    const seen = new Map(classes.map((c) => [c.id, c]));
    if (todo.some((c) => seen.get(c.id)?.held !== c.held || seen.get(c.id)?.coachUserId !== c.coach)) return { kind: "refuse", word: "class_changed" };
    if (taught.by === "coach" && !(await isTeacher(tx, gymId, taught.userId))) return { kind: "refuse", word: "coach_not_here" };
    const ids = todo.map((c) => c.id);
    if (taught.by === "not_held") {
      const counts = await endingCounts(tx, gymId, { sessionIds: ids });
      if (counts.booked + counts.waiting > 0 && counts.mark !== taught.confirm) {
        const people = await endingPeople(tx, gymId, { sessionIds: ids }, null, CLASS_BOOKINGS_ENDING_SHOWN);
        return { kind: "has_bookings", ending: { ...counts, people: people.map(endingPerson) } };
      }
    }
    for (const c of todo) {
      const next = becomes(c, taught);
      await tx`
        UPDATE gym_class_sessions
        SET coach_user_id = ${next.coach}, covered_for_user_id = ${next.coveredFor}, status = ${next.held ? "scheduled" : "cancelled"},
            attendance_left = ${next.left} ${next.confirmed ? tx`, confirmed_at = ${now}, confirmed_by = ${input.actorUserId}` : tx``}
        WHERE id = ${c.id} AND gym_id = ${gymId}`;
      // Ids, never a coach's name.
      await insertAudit(tx, {
        actorUserId: input.actorUserId,
        gymId,
        action: NOTES[taught.by],
        ...(taught.by === "coach" ? { targetType: "user", targetId: taught.userId } : { targetType: "gym_class_session", targetId: c.id }),
        meta: { classId: c.id, className: c.name, date: c.day, was: c.coach ?? "none" },
      });
    }
    if (taught.by === "not_held") await endClassBookings(tx, gymId, ids, now, { remove: false });
    return { kind: "ok", changed: todo.length };
  });
}

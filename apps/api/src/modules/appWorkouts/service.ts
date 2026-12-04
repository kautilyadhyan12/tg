// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d). The server works every number out
// from what the phone sent: the time less its pauses, the heart rate's average and highest (the readings are not kept),
// and the watch's calories only where somebody could have burned them. A workout kept keeps the person's streak alive
// (Kd, 2026-12-04), as a gym visit does, and earns no XP of its own: XP is worked out from KWAZO's own workouts and runs.
import {
  appGymKindName,
  appWorkoutKcalTaken,
  cleanPauses,
  heartStretches,
  heartSumsFrom,
  type AppWorkout,
  type SaveAppWorkoutRequest,
  type SaveAppWorkoutResponse,
} from "@app/shared";
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import { onWorkoutSynced } from "../gamification/service.js";
import { safeTimeZone } from "../gamification/streak.js";
import { knownTimeZone } from "../geo/repo.js";
import { getUserSyncContext } from "../users/service.js";
import * as repo from "./repo.js";

export interface AppWorkoutDeps {
  sql: Sql;
  now: () => Date;
  log: Pick<FastifyBaseLogger, "error">;
}

/** How far after the server's own clock a watch's workout may begin: a watch's clock a little ahead, never a workout that
 *  has not happened. */
export const AHEAD_MOST_MS = 24 * 3_600_000;

export const asAppWorkout = (r: repo.AppWorkoutRow): AppWorkout => ({
  id: r.id,
  kind: r.kind,
  kindName: appGymKindName(r.kind) ?? "Workout",
  name: r.name,
  startedAt: r.startedAt.toISOString(),
  endedAt: r.endedAt.toISOString(),
  movingS: r.movingS,
  kcal: r.kcal,
  heartAvg: r.heartAvg,
  heartMax: r.heartMax,
  fromApp: r.fromApp,
});

/** The person's zone, as the streak and the Calendar read it: one Postgres knows, else UTC. */
const zoneOf = async (sql: Sql, zone: string | null): Promise<string> => (await knownTimeZone(sql, safeTimeZone(zone))) ?? "UTC";

/** The streak, and the badges and XP after it, worked out again from the person's history. */
async function heal(deps: AppWorkoutDeps, userId: string): Promise<void> {
  const ctx = await getUserSyncContext(deps.sql, userId);
  await onWorkoutSynced({ sql: deps.sql }, userId, await zoneOf(deps.sql, ctx.timezone));
}

/** A workout whose start is past the server's clock and a day: not kept. */
export class FutureWorkoutError extends Error {
  constructor() {
    super("a gym workout from another app began more than a day ahead");
    this.name = "FutureWorkoutError";
  }
}

/** Saves one gym workout another app put into Health Connect, once (`repo.saveAppWorkout`). Null where the id is
 *  somebody else's. */
export async function saveAppWorkout(deps: AppWorkoutDeps, userId: string, input: SaveAppWorkoutRequest): Promise<SaveAppWorkoutResponse | null> {
  const startedAt = new Date(input.startedAt);
  if (startedAt.getTime() > deps.now().getTime() + AHEAD_MOST_MS) throw new FutureWorkoutError();
  const pausedMs = cleanPauses(input.pauses, input.elapsedMs).reduce((sum, [from, to]) => sum + (to - from), 0);
  const movingS = Math.round(Math.max(0, input.elapsedMs - pausedMs) / 1000);
  const heart = heartSumsFrom(heartStretches(input.heart, input.pauses, input.elapsedMs));
  const sent = input.timeZone !== undefined && safeTimeZone(input.timeZone) === input.timeZone ? input.timeZone : null;
  const timeZone = (await knownTimeZone(deps.sql, sent)) ?? (await knownTimeZone(deps.sql, (await getUserSyncContext(deps.sql, userId)).timezone));
  const saved = await repo.saveAppWorkout(deps.sql, userId, {
    id: input.workoutId,
    kind: input.kind,
    name: input.name,
    startedAt,
    endedAt: new Date(startedAt.getTime() + input.elapsedMs),
    movingS,
    kcal: appWorkoutKcalTaken(input.kcal, movingS) ? input.kcal : null,
    heart,
    timeZone,
    fromApp: input.app.name,
    fromPackage: input.app.id,
  });
  if (saved.status === "foreign") return null;
  // On every send that has the workout kept: a send whose first try failed here heals on the next.
  if (saved.status === "added" || saved.status === "had") await heal(deps, userId);
  return { status: saved.status, workout: "row" in saved ? asAppWorkout(saved.row) : null };
}

/** Deletes one of the person's own: true where it was theirs (now, or by an earlier Delete). The streak is worked out
 *  again, since that day may have had nothing else. */
export async function deleteAppWorkout(deps: AppWorkoutDeps, userId: string, id: string): Promise<boolean> {
  const removed = await repo.deleteAppWorkout(deps.sql, userId, id);
  if (!removed && !(await repo.wasDeleted(deps.sql, userId, id))) return false;
  try {
    await heal(deps, userId);
  } catch (err) {
    deps.log.error({ event: "app_workout.delete_heal_failed", errName: err instanceof Error ? err.name : typeof err }, "streak not worked out again");
  }
  return true;
}

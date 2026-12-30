// THE SWITCH TO NEW REWARDS (ROADMAP 45a): everybody's streak, badges and XP worked out once, quietly, straight after the
// update and its seed (`RUNBOOK/test-server.md`). Without it the first workout somebody saves is told it earned every badge
// their whole history now reaches, and their phone is told of them all. Safe to run twice: a second run changes nothing.
import type { Sql } from "postgres";
import { settleQuietly } from "./service.js";

export async function settleEverybody(
  deps: { sql: Sql; log: { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void } },
  userIds: readonly string[] | null = null,
): Promise<{ people: number; failed: number }> {
  const { sql, log } = deps;
  const people = await sql<{ id: string }[]>`
    SELECT id FROM users WHERE status = 'active' ${userIds === null ? sql`` : sql`AND id = ANY(${[...userIds]}::uuid[])`} ORDER BY id`;
  const run = { people: 0, failed: 0 };
  for (const { id } of people) {
    try {
      await settleQuietly({ sql }, id);
      run.people += 1;
    } catch (err) {
      run.failed += 1;
      log.warn({ event: "rewards.settle_failed", userId: id, errName: err instanceof Error ? err.name : typeof err }, "one person's rewards were not worked out; their next look does it");
    }
  }
  log.info({ event: "rewards.settled", ...run }, "everybody's rewards worked out");
  return run;
}

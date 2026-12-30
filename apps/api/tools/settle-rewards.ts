// Works out everybody's streak, badges and XP once, with nothing told on their phones: a step of the update that changes the
// rules (RUNBOOK/test-server.md), after its migrations and its seed. Safe to run twice.
//
//   corepack pnpm --filter api exec tsx tools/settle-rewards.ts
import pino from "pino";
import postgres from "postgres";
import { z } from "zod";
import { settleEverybody } from "../src/modules/gamification/everybody.js";

const env = z.object({ DATABASE_URL: z.url(), LOG_LEVEL: z.string().optional() }).safeParse(process.env);
if (!env.success) {
  console.error("Missing env: DATABASE_URL. (secrets never printed)");
  process.exit(1);
}

const log = pino({ level: env.data.LOG_LEVEL ?? "info" });
const sql = postgres(env.data.DATABASE_URL, { prepare: false, max: 4 });

try {
  const { failed } = await settleEverybody({ sql, log });
  await sql.end();
  process.exit(failed === 0 ? 0 : 1);
} catch (err) {
  log.fatal({ errName: err instanceof Error ? err.name : typeof err }, "rewards settle failed");
  await sql.end();
  process.exit(1);
}

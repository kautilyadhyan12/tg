// A race test holds a transaction open, starts the request under test, and lets go only once that request is waiting
// on the held lock. Waiting on Postgres itself, never on a fixed sleep: on a slow machine a request that has not reached
// its lock yet would pass with the lock removed.
import type { Sql, TransactionSql } from "postgres";

/** The held connection's id, read inside its transaction, to name it to `blockedBy`. */
export async function connectionId(tx: TransactionSql): Promise<number> {
  const [row] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
  if (row === undefined) throw new Error("no connection id");
  return row.pid;
}

/** Until another connection waits on a lock that connection `pid` holds. */
export async function blockedBy(sql: Sql, pid: number): Promise<void> {
  for (let i = 0; i < 500; i += 1) {
    const [row] = await sql<{ waiting: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE ${pid}::int = ANY (pg_blocking_pids(pid))) AS waiting`;
    if (row?.waiting === true) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`nothing waited on connection ${String(pid)}'s lock`);
}

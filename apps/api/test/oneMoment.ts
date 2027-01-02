// Not a test file itself. Counts of everybody in the database (the admin page's) move with whatever other test files are making at the
// same time. `inOneMoment` runs `look` on one frozen moment of the database, which nothing else can move, and keeps nothing `look`
// writes there: count, change your own row, count again, and the difference is that row's.
import type { Sql, TransactionSql } from "postgres";

class Rollback extends Error {}

export async function inOneMoment<T>(sql: Sql, look: (tx: TransactionSql) => Promise<T>): Promise<T> {
  const seen: { value: T }[] = [];
  await sql
    .begin("isolation level repeatable read", async (tx) => {
      seen.push({ value: await look(tx) });
      throw new Rollback();
    })
    .catch((err: unknown) => {
      if (!(err instanceof Rollback)) throw err;
    });
  const [first] = seen;
  if (first === undefined) throw new Error("the look answered nothing");
  return first.value;
}

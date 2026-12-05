// A FRESH CODE, FOR A TEST WHOSE SUBJECT IS SOMETHING ELSE (owner alerts, 2026-12-05). Connecting, finishing, choosing
// the location of and disconnecting Square need a sign-in that typed a code emailed to the account in the last 10
// minutes, and a password sign-in never has. Before such a call, `freshen` records that THIS sign-in typed one just now,
// as the "Confirm it's you" box would: one used confirm code kept with the sign-in. The rule itself is proved, through
// the real routes, in freshCode.square.test.ts. Cookies with no sign-in (a stranger) are left as they are.
import type { Sql } from "postgres";
import { ACCESS_COOKIE } from "../src/modules/auth/tokens.js";

interface Claims {
  sub?: unknown;
  fid?: unknown;
}

export async function freshen(sql: Sql, cookies: Record<string, string> | undefined): Promise<void> {
  const token = cookies?.[ACCESS_COOKIE];
  const payload = token?.split(".")[1];
  if (payload === undefined) return;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Claims;
  if (typeof claims.sub !== "string" || typeof claims.fid !== "string") return;
  await sql`
    INSERT INTO sign_in_codes (email, purpose, code_hash, user_id, expires_at, used_at, family_id)
    SELECT u.email, 'confirm', 'test-fixture', u.id, now() + interval '10 minutes', now(), ${claims.fid}::uuid
    FROM users u WHERE u.id = ${claims.sub} AND u.email IS NOT NULL`;
}

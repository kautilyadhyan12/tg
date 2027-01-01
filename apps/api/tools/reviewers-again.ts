// Apple's reviewers' accounts made ready again: each that a reviewer deleted is put back as it was, its membership with it.
// Run on the server, where the addresses are (RUNBOOK/test-server.md, "Apple's reviewers' sign-ins"):
//   $C exec api node --import tsx tools/reviewers-again.ts
// It touches only the addresses of APPLE_REVIEW_SIGN_INS, prints none of them and no code, and run again changes nothing.
import postgres from "postgres";
import { loadConfig } from "../src/config.js";
import { liveMoveOff } from "../src/modules/auth/repo.js";
import { emailHmac } from "../src/modules/orgs/invites/address.js";
import { inviteSettings } from "../src/modules/orgs/invites/settings.js";
import { bringReviewerBack } from "../src/modules/users/repo.js";

const SAYS = {
  back: "was deleted: back, with any membership the deletion ended",
  active: "nothing to do",
  gone: "deleted too long ago to put back: after the next daily purge, sign in with its code and add what it had, its membership too",
  none: "no account: sign in with its code, then add what it had, its membership too",
  moved: "its email address was changed in Settings, so its code no longer signs in: make a new address and code, here and in Apple's Notes",
};

const config = loadConfig(process.env);
const invites = inviteSettings(config);
const sql = postgres(config.DATABASE_URL, { prepare: false, max: 1 });
try {
  if (config.APPLE_REVIEW_SIGN_INS.length === 0) console.log("No reviewers' sign-ins are set (APPLE_REVIEW_SIGN_INS).");
  for (const [at, one] of config.APPLE_REVIEW_SIGN_INS.entries()) {
    const found = await bringReviewerBack(sql, one.email, invites === null ? null : emailHmac(invites.hmacKey, one.email));
    const said = found === "none" && (await liveMoveOff(sql, one.email)) !== null ? "moved" : found;
    console.log(`Sign-in ${String(at + 1)}: ${SAYS[said]}.`);
  }
} finally {
  await sql.end();
}

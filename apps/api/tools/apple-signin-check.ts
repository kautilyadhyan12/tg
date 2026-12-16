// Apple's real Sign in with Apple service, with the team's Sign in with Apple key (ROADMAP Stage 5 41k-i): the server's
// own code, run from the laptop. It reads Apple's published keys as the server does, and asks Apple's token service to
// exchange a made-up code and to forget a made-up token, signed with the key. Apple reads the code before the key, so a
// made-up code cannot prove the key: Apple answers "invalid_grant" whatever the key (measured 2026-12-16 with a key Apple
// never made). The key is first proved by the first real Apple sign-in, whose token the server then keeps.
//
//   APPLE_SIGN_IN_KEY_FILE=~/.kwazo/<the key>.p8 APPLE_SIGN_IN_KEY_ID=<its ID> APPLE_SIGN_IN_TEAM_ID=<the team's> \
//     corepack pnpm --filter api exec tsx tools/apple-signin-check.ts
//
// Nothing is printed of the key or of what Apple signs.
import { z } from "zod";
import { appleIdSchema } from "@app/shared";
import { appleKeyRing, createAppleTokenService, readAppleSignInKey } from "../src/modules/auth/apple.js";

const env = z
  .object({ APPLE_SIGN_IN_KEY_FILE: z.string().min(1), APPLE_SIGN_IN_KEY_ID: appleIdSchema, APPLE_SIGN_IN_TEAM_ID: appleIdSchema })
  .safeParse(process.env);
if (!env.success) {
  console.error("Set APPLE_SIGN_IN_KEY_FILE, APPLE_SIGN_IN_KEY_ID and APPLE_SIGN_IN_TEAM_ID. Nothing of them is printed.");
  process.exit(1);
}

// Apple's published keys, read and kept as the server reads them: one of the ids Apple signs with today must be found.
const page = (await (await fetch("https://appleid.apple.com/auth/keys")).json()) as { keys?: { kid?: unknown }[] };
const kids = (page.keys ?? []).map((key) => String(key.kid));
const ring = appleKeyRing();
const found = await Promise.all(kids.map(async (kid) => ((await ring.find(kid)) === null ? "missing" : "read")));
console.log(`Apple's published keys: ${String(kids.length)}, each read as an RSA key by the server: ${found.every((one) => one === "read") ? "yes" : "NO"}`);

const tokens = createAppleTokenService({
  clientId: "com.kwazo.app",
  key: readAppleSignInKey({ path: env.data.APPLE_SIGN_IN_KEY_FILE, keyId: env.data.APPLE_SIGN_IN_KEY_ID, teamId: env.data.APPLE_SIGN_IN_TEAM_ID }),
  now: Date.now,
});
console.log("The key file: read, one P-256 key, as Apple downloads it");
console.log(`Exchange of a made-up code: ${JSON.stringify(await tokens.exchange("c0ffee.0.made-up-code", "000000.made-up.0000"))}`);
console.log(`Forget of a made-up token: ${await tokens.revoke("made-up-refresh-token")}`);

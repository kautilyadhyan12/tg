// THE API FOR LOCAL WALKS AND CLICK-THROUGH SETUPS: the server `src/index.ts` starts, with the old
// password sign-in kept open, because the walks in apps/api/.cost still make their people with it
// (register, then login). The real server has no password doors (Kd, 2026-12-04;
// rulings/2026-12-04-old-password-sign-in.md). This refuses a database that is not on this
// computer, so a walk's people never land in real data, and `buildApp` refuses production.
// From the repo root, with the same variables as the dev api (each folder's FOLDER.md):
//   corepack pnpm --filter api exec node --import tsx tools/local-api.ts
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { assertMemberFileDecoders } from "../src/modules/orgs/memberList/decodeText.js";

const config = loadConfig(process.env);
const host = new URL(config.DATABASE_URL).hostname.toLowerCase();
if (host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") {
  throw new Error("tools/local-api.ts runs only on a database on this computer (localhost).");
}
assertMemberFileDecoders();
const app = await buildApp(config, { oldPasswordSignIn: true });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().then(() => {
      process.exit(0);
    });
  });
}

await app.listen({ port: config.PORT, host: "localhost" });
app.log.info("local api: the old password sign-in is open, for walks only");

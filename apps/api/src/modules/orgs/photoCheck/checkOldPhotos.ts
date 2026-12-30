// The photos members added before 44e were never checked. Run once on a server when it first gets 44e, before anybody is told
// photos are checked (RUNBOOK/test-server.md). It asks OpenAI's free check about every member's photo the staff were not asked
// about, changes nothing, and names the ones it refuses so that they can be looked at and removed on Updates. A photo whose
// person has not agreed to AI Photo Analysis (41n) is not sent: it is named as "not agreed", to be looked at by eye.
//
//   $C exec api node --import tsx src/modules/orgs/photoCheck/checkOldPhotos.ts      with the api's own settings
//
// A program of its own, here and not in tools/, which the server's image leaves out. Nothing imports it.
//
// It prints ids only: no name, no address, no photo. It ends with 1 where a photo was refused or could not be checked.
import postgres from "postgres";
import { z } from "zod";
import { createDiskPhotoStore } from "../gymPage/photoStore.js";
import { createOpenAiPhotoCheck } from "./openai.adapter.js";
import { checkOldPhotos } from "./oldPhotos.js";

const env = z.object({ DATABASE_URL: z.string().min(1), PHOTO_DIR: z.string().min(1), OPENAI_API_KEY: z.string().min(1) }).safeParse(process.env);
if (!env.success) {
  console.error(`Not set: ${env.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  process.exit(2);
}
const say = (data: object, message: string): void => {
  console.error(message, JSON.stringify(data));
};
const sql = postgres(env.data.DATABASE_URL, { prepare: false, max: 1 });
const store = createDiskPhotoStore(env.data.PHOTO_DIR);
const check = createOpenAiPhotoCheck(env.data.OPENAI_API_KEY, { redis: { setNx: () => Promise.resolve(false) }, log: { warn: say, error: say }, reportError: () => undefined });
let counts = new Map<string, number>();
try {
  counts = await checkOldPhotos({
    sql,
    photos: store,
    check,
    name: (line) => {
      console.log(line);
    },
  });
} finally {
  await sql.end({ timeout: 5 });
}
console.log(counts.size === 0 ? "no member's photo here" : [...counts].map(([answer, n]) => `${answer} ${String(n)}`).join(" · "));
process.exit([...counts.keys()].every((answer) => answer === "fine") ? 0 : 1);

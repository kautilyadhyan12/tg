// Apple's real notification service, with the team's key (ROADMAP Stage 5 41j-ii): the server's own sender, run from the
// laptop. With no address it asks both of Apple's services to notify a made-up iPhone: Apple answering "BadDeviceToken"
// means it took the key and the app's name and refused only the address, and "InvalidProviderToken" that it refused the
// key. With a real iPhone's address (the borrowed iPhone's sitting) it sends that iPhone one notification.
//
//   APNS_KEY_FILE=~/.kwazo/<the key>.p8 APNS_KEY_ID=<its ID> APNS_TEAM_ID=<the team's> \
//     corepack pnpm --filter api exec tsx tools/apple-push-check.ts [<address> [sandbox]]
//
// Nothing is printed of the key, and an address only by its first six characters.
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { APPLE_ADDRESS, appleIdSchema } from "@app/shared";
import { createApnsSender, readAppleKey } from "../src/modules/push/apns.adapter.js";

const env = z
  .object({ APNS_KEY_FILE: z.string().min(1), APNS_KEY_ID: appleIdSchema, APNS_TEAM_ID: appleIdSchema, APNS_TOPIC: z.string().min(3).default("com.kwazo.app") })
  .safeParse(process.env);
if (!env.success) {
  console.error("Set APNS_KEY_FILE, APNS_KEY_ID and APNS_TEAM_ID (and APNS_TOPIC for a copy). Nothing of them is printed.");
  process.exit(1);
}
const args = z
  .union([z.tuple([]), z.tuple([z.string().regex(APPLE_ADDRESS)]), z.tuple([z.string().regex(APPLE_ADDRESS), z.literal("sandbox")])])
  .safeParse(process.argv.slice(2).map((arg) => arg.toLowerCase()));
if (!args.success) {
  console.error("Usage: apple-push-check.ts [<an iPhone's address, Apple's hex> [sandbox]]");
  process.exit(2);
}

const key = readAppleKey({ path: env.data.APNS_KEY_FILE, keyId: env.data.APNS_KEY_ID, teamId: env.data.APNS_TEAM_ID });
let last = { status: 0, reason: "" };
const sender = createApnsSender({
  key,
  topic: env.data.APNS_TOPIC,
  now: () => new Date(),
  heard: (answer) => {
    last = answer;
  },
});
const services = args.data.length === 0 ? (["ios", "ios-sandbox"] as const) : args.data[1] === "sandbox" ? (["ios-sandbox"] as const) : (["ios"] as const);
const token = args.data[0] ?? randomBytes(32).toString("hex");
try {
  for (const platform of services) {
    last = { status: 0, reason: "" };
    const result = await sender.send({
      token,
      platform,
      userId: randomUUID(),
      title: "KWAZO",
      body: "A test notification from KWAZO's server.",
      tag: "apple-push-check",
      channelId: "gym-messages",
      data: { kind: "apple_push_check" },
    });
    const service = platform === "ios" ? "Apple's service" : "Apple's test service";
    console.log(`${service}, ${env.data.APNS_TOPIC}, address ${token.slice(0, 6)}…: ${result} (HTTP ${String(last.status)}${last.reason === "" ? "" : `, ${last.reason}`})`);
  }
} finally {
  sender.close();
}

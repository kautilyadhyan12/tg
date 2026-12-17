// What telling iPhones costs at full size (ROADMAP Stage 5 41j-ii; CLAUDE.md §4 "Cost at full size"). The launch shape,
// 20 gyms of 200 members, every member with an iPhone told at once (a message to every member), through the worker's own
// Apple sender to a stand-in for Apple on this machine: the sender's own work, not Apple's network. The worker sends; the
// api, which answers people, does none of it. Measured: the longest the worker's one thread is held by one send, its whole
// CPU time, and the same for words past Apple's limit, which are shortened before sending.
//
//   corepack pnpm --filter api exec tsx tools/measure-apple-push-cost.ts [--people=4000]
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import http2 from "node:http2";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { createApnsSender } from "../src/modules/push/apns.adapter.js";

const peopleArg = process.argv.find((a) => a.startsWith("--people="));
const PEOPLE = peopleArg === undefined ? 4000 : Number(peopleArg.slice("--people=".length));

const server = http2.createServer();
server.on("stream", (stream) => {
  stream.on("data", () => undefined);
  stream.on("end", () => {
    stream.respond({ ":status": 200 });
    stream.end();
  });
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
if (address === null || typeof address === "string") throw new Error("no port");
const origin = `http://127.0.0.1:${String(address.port)}`;

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const sender = createApnsSender({ key: { keyId: "ABC123DEFG", teamId: "TEAM456XYZ", privateKey }, topic: "com.kwazo.app", now: () => new Date(), services: { ios: origin, "ios-sandbox": origin } });

async function run(label: string, body: string): Promise<void> {
  const loop = monitorEventLoopDelay({ resolution: 1 });
  loop.enable();
  const cpu = process.cpuUsage();
  const started = performance.now();
  let longestSync = 0;
  let sent = 0;
  for (let i = 0; i < PEOPLE; i += 1) {
    const message = {
      token: randomBytes(32).toString("hex"),
      platform: "ios" as const,
      userId: randomUUID(),
      title: `Gym ${String(i % 20)} · 2 new messages`,
      body,
      tag: randomUUID(),
      channelId: "gym-messages",
      data: { kind: "gym_inbox", gymId: randomUUID() },
    };
    const before = performance.now();
    const sending = sender.send(message);
    longestSync = Math.max(longestSync, performance.now() - before);
    if ((await sending) === "sent") sent += 1;
  }
  const wall = performance.now() - started;
  const used = process.cpuUsage(cpu);
  loop.disable();
  console.log(
    `${label}: ${String(sent)} of ${String(PEOPLE)} sent in ${wall.toFixed(0)} ms; worker CPU ${((used.user + used.system) / 1000).toFixed(0)} ms ` +
      `(${(((used.user + used.system) / 1000) / PEOPLE).toFixed(3)} ms a notification); longest hold by one send ${longestSync.toFixed(2)} ms; ` +
      `event loop delay max ${(loop.max / 1e6).toFixed(1)} ms, p99 ${(loop.percentile(99) / 1e6).toFixed(1)} ms`,
  );
}

try {
  await run("Short words", "Class moved to 7 pm.");
  await run("Words past Apple's limit (8,400 characters, shortened)", "Class moved to 7 pm. ".repeat(400));
} finally {
  sender.close();
  server.close();
}

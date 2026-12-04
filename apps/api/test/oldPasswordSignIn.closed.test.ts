// THE REAL SERVER HAS NO PASSWORD DOORS (Kd, 2026-12-04; rulings/2026-12-04-old-password-sign-in.md).
// The app built exactly as `src/index.ts` builds it answers "not found" on each of the six old
// password routes, while the emailed code still works; only the tests' and local walks' builds open
// them, and a production build refuses to. No database is reached: every request here is answered
// before one would be.
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp as testsBuildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const { buildApp } = await vi.importActual<typeof import("../src/app.js")>("../src/app.js");

const env = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://nobody:nobody@localhost:1/none",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "closed-doors-test-secret-0123456789abc", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

/** The six, each with a body its route would have taken. */
const OLD_DOORS: { url: string; body: Record<string, string> }[] = [
  { url: "/v1/auth/register", body: { email: "someone@example.com", password: "a-long-password-1", displayName: "Someone" } }, // gitleaks:allow
  { url: "/v1/auth/login", body: { email: "someone@example.com", password: "a-long-password-1" } }, // gitleaks:allow
  { url: "/v1/auth/verify-email", body: { token: "a".repeat(64) } },
  { url: "/v1/auth/forgot-password", body: { email: "someone@example.com" } },
  { url: "/v1/auth/reset-password", body: { token: "a".repeat(64), password: "a-long-password-2" } }, // gitleaks:allow
  { url: "/v1/auth/change-password", body: { currentPassword: "a-long-password-1", newPassword: "a-long-password-2" } }, // gitleaks:allow
];

const post = (app: FastifyInstance, url: string, body: unknown) =>
  app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload: JSON.stringify(body) });

const opened: FastifyInstance[] = [];
afterAll(async () => {
  for (const app of opened) await app.close();
});

describe("the old password sign-in on the real server", () => {
  it("the app built as src/index.ts builds it answers not found on each of the six, and the emailed code still answers", async () => {
    const app = await buildApp(loadConfig(env));
    opened.push(app);
    for (const door of OLD_DOORS) {
      const res = await post(app, door.url, door.body);
      expect(res.statusCode, door.url).toBe(404);
      expect(res.body, door.url).not.toMatch(/email_taken|already exists|invalid_credentials/i);
    }
    // The sign-in that stays: its door is there (a body it refuses, so no code is sent and no database is asked).
    expect((await post(app, "/v1/auth/code/send", {})).statusCode).toBe(400);
    expect((await post(app, "/v1/auth/code/verify", {})).statusCode).toBe(400);
  });

  it("a stranger asking whether an address has an account gets the same not found for any address", async () => {
    const app = await buildApp(loadConfig(env));
    opened.push(app);
    const one = await post(app, "/v1/auth/register", { email: "kd@example.com", password: "a-long-password-1", displayName: "A" }); // gitleaks:allow
    const two = await post(app, "/v1/auth/register", { email: "nobody-at-all@example.com", password: "a-long-password-1", displayName: "B" }); // gitleaks:allow
    expect([one.statusCode, two.statusCode]).toEqual([404, 404]);
    expect(one.json<{ error: string }>().error).toBe(two.json<{ error: string }>().error);
  });

  it("a production build refuses to open them", async () => {
    await expect(buildApp({ ...loadConfig(env), NODE_ENV: "production" }, { oldPasswordSignIn: true })).rejects.toThrow(
      "The old password sign-in is for tests and local walks only: the real server never opens it.",
    );
  });

  it("the tests' own app still has them (test/openOldPasswordSignIn.ts), so a test that uses them is not reading not found", async () => {
    const app = await testsBuildApp(loadConfig(env));
    opened.push(app);
    for (const door of OLD_DOORS) {
      expect((await post(app, door.url, {})).statusCode, door.url).not.toBe(404);
    }
  });

  it("nothing the real server runs asks for them: only the builder and the sign-in routes name the switch", async () => {
    const dockerfile = await readFile(new URL("../../../infra/Dockerfile", import.meta.url), "utf8");
    expect(dockerfile).toContain('CMD ["node", "--import", "tsx", "src/index.ts"]');
    const src = fileURLToPath(new URL("../src/", import.meta.url));
    const files = (await readdir(src, { recursive: true })).filter((f) => f.endsWith(".ts"));
    const naming: string[] = [];
    for (const file of files) {
      if ((await readFile(join(src, file), "utf8")).includes("oldPasswordSignIn")) naming.push(file.replaceAll("\\", "/"));
    }
    expect(naming.sort()).toEqual(["app.ts", "modules/auth/routes.ts"]);
  });
});

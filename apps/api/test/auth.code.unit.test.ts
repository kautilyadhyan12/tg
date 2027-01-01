// Sign-in code primitives and the Resend transport, with no database and no
// network: the code's shape, the keyed hash, and the ONE HTTPS call — its
// request shape, and that a failure never carries the key or the address.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { FastifyBaseLogger } from "fastify";
import { createResendTransport, EmailTransportError, type EmailMessage } from "../src/email/resend.js";
import { accountDeletionEmail, deleteAccountCodeEmail, signInCodeEmail } from "../src/email/templates.js";
import { mintSixDigitCode, signInCodeHash } from "../src/modules/auth/tokens.js";
import { createLogOnlyEmailSender } from "../src/modules/auth/email.js";
import { createLogOnlyUsersEmailSender, createResendUsersEmailSender } from "../src/modules/users/email.js";
import { DPDP_RETENTION_DAYS } from "../src/retention.js";
import { loadConfig } from "../src/config.js";
import { APPLE_SIGN_IN_TEST_SETTINGS } from "./appleSignInSettings.js";

/** Structural stand-in for the pino logger — no `as` (R2.2). */
const quietLog: Pick<FastifyBaseLogger, "info" | "warn" | "error"> = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
// The senders take the full FastifyBaseLogger type; the three methods above
// are the only ones they call. Widened through `unknown` is the one cast this
// file needs, and it is in a test, not in src.
const log = quietLog as unknown as FastifyBaseLogger;

describe("mintSixDigitCode", () => {
  it("is always exactly six digits, leading zeros kept", () => {
    for (let i = 0; i < 2000; i++) expect(mintSixDigitCode()).toMatch(/^\d{6}$/);
  });
});

describe("signInCodeHash", () => {
  const secret = "unit-test-secret-0123456789abcdef-32"; // gitleaks:allow
  it("is deterministic, hex, and never contains the code", () => {
    const a = signInCodeHash(secret, { purpose: "sign_in", email: "a@example.com", code: "123456" });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("123456");
    expect(signInCodeHash(secret, { purpose: "sign_in", email: "a@example.com", code: "123456" })).toBe(a);
  });
  it("changes with the code, the address, the purpose AND the secret", () => {
    const base = { purpose: "sign_in", email: "a@example.com", code: "123456" };
    const a = signInCodeHash(secret, base);
    expect(signInCodeHash(secret, { ...base, code: "123457" })).not.toBe(a);
    expect(signInCodeHash(secret, { ...base, email: "b@example.com" })).not.toBe(a);
    expect(signInCodeHash(secret, { ...base, purpose: "delete_account" })).not.toBe(a);
    expect(signInCodeHash("another-secret-0123456789abcdef-32", base)).not.toBe(a);
  });
});

describe("config: email service", () => {
  const good = {
    DATABASE_URL: "postgres://x:y@localhost:5432/z",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_SECRET: "config-test-secret-0123456789abcdef-32", // gitleaks:allow
    REDIS_URL: "redis://localhost:6379",
  };
  it("production refuses to boot without a Resend key", () => {
    expect(() => loadConfig({ ...good, NODE_ENV: "production" })).toThrow(/RESEND_API_KEY/);
  });
  it("the reviewers' address and code are set together, the code six digits, the address kept in small letters (21c-i)", () => {
    expect(() => loadConfig({ ...good, REVIEW_EMAIL: "play-q7x2m9@getkwazo.com" })).toThrow(/REVIEW_CODE/);
    expect(() => loadConfig({ ...good, REVIEW_CODE: "406213" })).toThrow(/REVIEW_CODE/);
    for (const bad of ["40621", "4062133", "40621a", " 406213", ""]) {
      expect(() => loadConfig({ ...good, REVIEW_EMAIL: "play-q7x2m9@getkwazo.com", REVIEW_CODE: bad }), bad).toThrow(/REVIEW_CODE/);
    }
    expect(() => loadConfig({ ...good, REVIEW_EMAIL: "review", REVIEW_CODE: "406213" })).toThrow(/REVIEW_EMAIL/);
    const set = loadConfig({ ...good, REVIEW_EMAIL: " Play-Q7X2M9@GetKwazo.com ", REVIEW_CODE: "406213" });
    expect(set.REVIEW_EMAIL).toBe("play-q7x2m9@getkwazo.com");
    expect(set.REVIEW_CODE).toBe("406213");
    const unset = loadConfig(good);
    expect(unset.REVIEW_EMAIL).toBeUndefined();
    expect(unset.REVIEW_CODE).toBeUndefined();
  });
  it("Apple's reviewers' sign-ins: each an address and six digits, no address twice, and no message names a code", () => {
    const read = (written: string, more: Record<string, string> = {}) => loadConfig({ ...good, ...more, APPLE_REVIEW_SIGN_INS: written }).APPLE_REVIEW_SIGN_INS;
    expect(read(" Apple-A1@GetKwazo.com:518204, apple-b2@getkwazo.com:730916 ")).toEqual([
      { email: "apple-a1@getkwazo.com", code: "518204" },
      { email: "apple-b2@getkwazo.com", code: "730916" },
    ]);
    expect(loadConfig(good).APPLE_REVIEW_SIGN_INS).toEqual([]);
    for (const bad of ["a@getkwazo.com", "a@getkwazo.com:51820", "a@getkwazo.com:5182044", "apple:518204", "a@getkwazo.com:518204,", "a@getkwazo.com:518204,A@getkwazo.com:730916"]) {
      let said = "";
      try {
        read(bad);
      } catch (err) {
        said = String(err);
      }
      expect(said, bad).toContain("APPLE_REVIEW_SIGN_INS");
      expect(said, bad).not.toMatch(/\d{5}/);
    }
    // Google's reviewers' address is not one of them: it signs in only, and a deletion there would lock the next reviewer out.
    expect(() => read("play-q7x2m9@getkwazo.com:518204", { REVIEW_EMAIL: "play-q7x2m9@getkwazo.com", REVIEW_CODE: "406213" })).toThrow(/APPLE_REVIEW_SIGN_INS/);
  });
  it("a key without a sender line is refused in every environment", () => {
    expect(() => loadConfig({ ...good, NODE_ENV: "development", RESEND_API_KEY: "re_x" })).toThrow(/EMAIL_FROM/);
  });
  it("a malformed sender line fails at BOOT, not on the first send", () => {
    for (const bad of ["hello", "AI Home Gym", "AI Home Gym <hi>", "<hi@example.com", "hi@example"]) {
      expect(() => loadConfig({ ...good, NODE_ENV: "development", RESEND_API_KEY: "re_x", EMAIL_FROM: bad }), bad).toThrow(/EMAIL_FROM/);
    }
    for (const ok of ["AI Home Gym <hi@example.com>", "hi@example.com", "Kd's Gym <no-reply@mail.example.co.in>"]) {
      expect(loadConfig({ ...good, NODE_ENV: "development", RESEND_API_KEY: "re_x", EMAIL_FROM: ok }).EMAIL_FROM, ok).toBe(ok);
    }
  });
  it("the daily code ceiling defaults, and is overridable", () => {
    expect(loadConfig({ ...good, NODE_ENV: "development" }).CODE_EMAILS_PER_DAY).toBe(5000);
    expect(loadConfig({ ...good, NODE_ENV: "development", CODE_EMAILS_PER_DAY: "12" }).CODE_EMAILS_PER_DAY).toBe(12);
    expect(() => loadConfig({ ...good, NODE_ENV: "development", CODE_EMAILS_PER_DAY: "0" })).toThrow(/CODE_EMAILS_PER_DAY/);
  });
  it("dev boots with neither; production boots with both", () => {
    expect(loadConfig({ ...good, NODE_ENV: "development" }).RESEND_API_KEY).toBeUndefined();
    const live = {
      ...good,
      NODE_ENV: "production",
      RESEND_API_KEY: "re_x",
      EMAIL_FROM: "AI Home Gym <hi@example.com>",
      TURNSTILE_SITE_KEY: "site",
      TURNSTILE_SECRET_KEY: "secret",
      PHOTO_DIR: "/srv/aihg/photos",
      HEIGHTS_DIR: "/srv/aihg/heights",
      SUPPORT_EMAIL: "help@example.com",
      ...APPLE_SIGN_IN_TEST_SETTINGS,
    };
    const prod = loadConfig(live);
    expect(prod.EMAIL_FROM).toBe("AI Home Gym <hi@example.com>");
    // Online, a code that never changes may name only an address at the website's own name: nobody else's, whatever is typed there.
    const online = { ...live, WEB_ORIGIN: "https://getkwazo.com" };
    expect(loadConfig({ ...online, APPLE_REVIEW_SIGN_INS: "apple-a1@getkwazo.com:518204" }).APPLE_REVIEW_SIGN_INS).toHaveLength(1);
    for (const other of ["somebody@gmail.com", "a@mail.getkwazo.com", "a@getkwazo.com.au", "a@notgetkwazo.com"]) {
      expect(() => loadConfig({ ...online, APPLE_REVIEW_SIGN_INS: `apple-a1@getkwazo.com:518204,${other}:730916` }), other).toThrow(/APPLE_REVIEW_SIGN_INS/);
    }
  });
});

describe("createResendTransport", () => {
  const ok = () => new Response(JSON.stringify({ id: "msg_1" }), { status: 200, headers: { "content-type": "application/json" } });

  it("POSTs one message to Resend with the bearer key and the from line", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(ok());
    const transport = createResendTransport({ apiKey: "re_secret", from: "AI Home Gym <hi@example.com>", fetchImpl });
    await transport.send({ to: "kd@example.com", subject: "s", text: "t", html: "<p>t</p>" });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [urlArg, init] = fetchImpl.mock.calls[0] ?? [];
    expect(urlArg).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    const headers = init?.headers;
    expect(headers).toMatchObject({ Authorization: "Bearer re_secret", "Content-Type": "application/json" });
    const raw = init?.body;
    if (typeof raw !== "string") throw new Error("the request body must be a JSON string");
    const body = JSON.parse(raw) as Record<string, unknown>;
    expect(body).toEqual({
      from: "AI Home Gym <hi@example.com>",
      to: ["kd@example.com"],
      subject: "s",
      text: "t",
      html: "<p>t</p>",
    });
  });

  it("a member email's own From line is sent instead of the transport's; a message without one keeps the transport's", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(ok()));
    const transport = createResendTransport({ apiKey: "re_secret", from: "AI Home Gym <hi@example.com>", fetchImpl });
    await transport.send({ to: "m@example.com", subject: "s", text: "t", html: "<p>t</p>", from: "Iron House via KWAZO <invites@example.com>" });
    await transport.send({ to: "m@example.com", subject: "s", text: "t", html: "<p>t</p>" });
    const froms = fetchImpl.mock.calls.map(([, init]) => {
      const raw = init?.body;
      if (typeof raw !== "string") throw new Error("the request body must be a JSON string");
      return (JSON.parse(raw) as { from: unknown }).from;
    });
    expect(froms).toEqual(["Iron House via KWAZO <invites@example.com>", "AI Home Gym <hi@example.com>"]);
  });

  it("a message's idempotency key goes to Resend as its header and never in the body; Resend's answer that the key was used counts as sent", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(new Response(JSON.stringify({ name: "invalid_idempotent_request" }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ name: "concurrent_idempotent_requests" }), { status: 409 }));
    const transport = createResendTransport({ apiKey: "re_secret", from: "x <hi@example.com>", fetchImpl });
    await transport.send({ to: "a@example.com", subject: "s", text: "t", html: "h", idempotencyKey: "a".repeat(64) });
    await transport.send({ to: "a@example.com", subject: "s", text: "t", html: "h" });
    const headers = fetchImpl.mock.calls.map(([, init]) => init?.headers);
    expect(headers[0]).toMatchObject({ "Idempotency-Key": "a".repeat(64) });
    expect(headers[1]).not.toHaveProperty("Idempotency-Key");
    const raw = fetchImpl.mock.calls[0]?.[1]?.body;
    expect(typeof raw === "string" && raw.includes("a".repeat(64))).toBe(false);
    // The key was used already, with another body: the first send went.
    await transport.send({ to: "a@example.com", subject: "s", text: "t", html: "h", idempotencyKey: "a".repeat(64) });
    // Its first send still running: no clear answer, so it is tried again later.
    await expect(transport.send({ to: "a@example.com", subject: "s", text: "t", html: "h", idempotencyKey: "a".repeat(64) })).rejects.toBeInstanceOf(EmailTransportError);
  });

  it("a non-2xx answer throws with the status and WITHOUT the key or the address", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ message: "kd@example.com is not allowed" }), { status: 422 }),
    );
    const transport = createResendTransport({ apiKey: "re_secret", from: "x <hi@example.com>", fetchImpl });
    let caught: unknown;
    try {
      await transport.send({ to: "kd@example.com", subject: "s", text: "t", html: "h" });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(EmailTransportError);
    const message = caught instanceof Error ? caught.message : "";
    expect(message).toContain("422");
    expect(message).not.toContain("re_secret");
    expect(message).not.toContain("kd@example.com");
  });

  it("a network failure or a bodyless 200 also throws (a send is only a send when Resend says so)", async () => {
    const down = createResendTransport({
      apiKey: "k",
      from: "x <hi@example.com>",
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed")),
    });
    await expect(down.send({ to: "a@example.com", subject: "s", text: "t", html: "h" })).rejects.toBeInstanceOf(EmailTransportError);

    const empty = createResendTransport({
      apiKey: "k",
      from: "x <hi@example.com>",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 200 })),
    });
    await expect(empty.send({ to: "a@example.com", subject: "s", text: "t", html: "h" })).rejects.toBeInstanceOf(EmailTransportError);
  });
});

describe("the code emails", () => {
  it("carry the code in the subject and both bodies, the life in minutes, and no link", () => {
    const m = signInCodeEmail("kd@example.com", "042917", 10);
    expect(m.to).toBe("kd@example.com");
    expect(m.subject).toContain("042917");
    expect(m.text).toContain("042917");
    expect(m.html).toContain("042917");
    expect(m.text).toContain("10 minutes");
    expect(m.text).not.toMatch(/https?:\/\//);
    expect(m.html).not.toMatch(/<a\s/i);
  });
  it("name the app KWAZO, as testers read it in their inbox, never AI Home Gym (21c-i)", () => {
    const signIn = signInCodeEmail("kd@example.com", "042917", 10);
    expect(signIn.subject).toBe("042917 is your KWAZO code");
    const deletion = deleteAccountCodeEmail("kd@example.com", "042917", 10);
    const undo = accountDeletionEmail("kd@example.com", "Kd", "https://app.example/restore-account?token=abc", 14);
    for (const m of [signIn, deletion, undo]) {
      expect(`${m.subject}\n${m.text}\n${m.html}`).toContain("KWAZO");
      expect(`${m.subject}\n${m.text}\n${m.html}`).not.toContain("AI Home Gym");
    }
  });
  it("the server and the shared words write the app's old name nowhere, so no email can carry it (21c-i)", () => {
    // Email words come from the server's own files and from packages/shared (orgWords, the lead and legal words).
    for (const folder of ["../src/", "../../../packages/shared/src/"]) {
      const src = fileURLToPath(new URL(folder, import.meta.url));
      const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
      expect(files.length, folder).toBeGreaterThan(20);
      const old = files.filter((f) => readFileSync(join(src, f), "utf8").includes("AI Home Gym"));
      expect(old, folder).toEqual([]);
    }
  });
  it("the deletion email says what the code is for", () => {
    const m = deleteAccountCodeEmail("kd@example.com", "042917", 10);
    expect(m.subject).toMatch(/deletion/i);
    expect(m.text).toContain("account that uses this email address. If there is one, type this code");
  });
  it("the undo email carries exactly one link, to our restore page, and the real window", () => {
    const m = accountDeletionEmail("kd@example.com", "Kd", "https://app.example/restore-account?token=abc", 14);
    expect(m.text.match(/https?:\/\//g)).toHaveLength(1);
    expect(m.text).toContain("https://app.example/restore-account?token=abc");
    expect(m.html.match(/<a\s/g)).toHaveLength(1);
    expect(m.subject).toContain("14 days");
    expect(m.text).toContain("14 days");
  });
});

describe("the senders never claim a delivery they did not make", () => {
  it("the log-only senders REJECT every method whose caller reports a send", async () => {
    await expect(createLogOnlyEmailSender(log).sendSignInCodeEmail("a@example.com", "123456")).rejects.toThrow(/NOT sent/);
    const users = createLogOnlyUsersEmailSender(log);
    await expect(users.sendAccountDeleteCodeEmail("a@example.com", "123456")).rejects.toThrow(/NOT sent/);
    await expect(users.sendAccountDeletionEmail("a@example.com", "A", "tok")).rejects.toThrow(/NOT sent/);
  });

  it("the Resend users sender SENDS the undo email, with the restore link on the web origin", async () => {
    // A deletion with no undo email is a deletion with no undo. The link is
    // built from WEB_ORIGIN and the page exists (apps/web /restore-account).
    const sent: EmailMessage[] = [];
    const sender = createResendUsersEmailSender({ send: (m) => { sent.push(m); return Promise.resolve(); } }, log, "https://app.example");
    await sender.sendAccountDeletionEmail("kd@example.com", "Kd", "raw-token-value");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("kd@example.com");
    expect(sent[0]?.text).toContain("https://app.example/restore-account?token=raw-token-value");
    expect(sent[0]?.subject).toContain(`${String(DPDP_RETENTION_DAYS)} days`);
  });
});

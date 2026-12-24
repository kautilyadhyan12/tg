// An exercise's picture and clip on the server (job 62a), against REAL Postgres. DATABASE_URL-gated.
// The first block is the job's worst thing: another exercise's picture or clip sent under a name, so somebody copies
// the wrong movement. The bytes sent are only ever the ones the name names, and only for a file an exercise names.
//
// The squat's, the plank's and the curl's published rows are given test pictures, and the calf raise's voice taken out,
// while the publish lock is held on one connection of this file's own, and put back before it is let go: every other test
// file's seed publishes the real folder, and waits for the lock meanwhile, so it never sees, or undoes, the test's rows.
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres, { type ReservedSql } from "postgres";
import { libraryMediaFileSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { createDiskMediaStore, holdsItsName, type LibraryMediaStore } from "../src/modules/library/media.js";
import { readVoices, withVoices } from "../src/modules/library/voice.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "library-media-secret-0123456789ab-32", // dummy test value, gitleaks:allow
  LOG_LEVEL: "fatal",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});

let ipCounter = 0;
const nextIp = () => `10.62.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const named = (file: string) => libraryMediaFileSchema.parse(file);

/** A WebP's and an MP4's first bytes, then something of the exercise's own, so each has its own sha256. */
const webp = (what: string) => Buffer.concat([Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1"), Buffer.from(what)]);
const mp4 = (what: string) => Buffer.concat([Buffer.from("\x00\x00\x00\x18ftypisom\x00\x00\x02\x00", "latin1"), Buffer.from(what)]);

const SQUAT_PICTURE = webp("the squat's own picture");
const PLANK_PICTURE = webp("the plank's own picture");
const SQUAT_CLIP = mp4("the squat's own clip");
/** The squat's picture made small for the lists, and the camera question's picture (53m-i). */
const SQUAT_SMALL = webp("the squat's own small picture");
const SQUAT_TRACKED = webp("the squat's own frame for the camera's question");
const SQUAT_SMALL_FILE = `${sha(SQUAT_SMALL)}.webp`;
const SQUAT_TRACKED_FILE = `${sha(SQUAT_TRACKED)}.webp`;
const SQUAT_PICTURE_FILE = `${sha(SQUAT_PICTURE)}.webp`;
const PLANK_PICTURE_FILE = `${sha(PLANK_PICTURE)}.webp`;
const SQUAT_CLIP_FILE = `${sha(SQUAT_CLIP)}.mp4`;
/** The name the plank's clip is published under; the server's file of that name holds the squat's clip: swapped. */
const PLANK_CLIP_FILE = `${sha(mp4("the plank's own clip, as it was made"))}.mp4`;
/** A file on the server that no exercise names. */
const LOOSE = webp("a picture no exercise names");
const LOOSE_FILE = `${sha(LOOSE)}.webp`;
/** Bytes that are their name's sha256 but not a WebP. */
const NOT_A_PICTURE = Buffer.from("plain words, named as if they were a picture");
const NOT_A_PICTURE_FILE = `${sha(NOT_A_PICTURE)}.webp`;
/** A removed exercise's own picture and clip: whole, held by the server, each its name's sha256, so only the
 *  exercise's status can keep them from being sent. */
const REMOVED_PICTURE = webp("the removed curl's own picture");
const REMOVED_CLIP = mp4("the removed curl's own clip");
const REMOVED_PICTURE_FILE = `${sha(REMOVED_PICTURE)}.webp`;
const REMOVED_CLIP_FILE = `${sha(REMOVED_CLIP)}.mp4`;
/** A question picture the squat comes to name only after the test's first requests (53m-i: the files named are kept in memory). */
const LATER = webp("the squat's question picture, published later");
const LATER_FILE = `${sha(LATER)}.webp`;
const REMOVED_SMALL = webp("the removed curl's own small picture");
const REMOVED_TRACKED = webp("the removed curl's own frame for the camera's question");
const REMOVED_SMALL_FILE = `${sha(REMOVED_SMALL)}.webp`;
const REMOVED_TRACKED_FILE = `${sha(REMOVED_TRACKED)}.webp`;

/** What the server's folder holds, by name; the plank's clip holds the squat's clip's bytes. */
const held = new Map<string, Buffer>([
  [SQUAT_PICTURE_FILE, SQUAT_PICTURE],
  [PLANK_PICTURE_FILE, PLANK_PICTURE],
  [SQUAT_CLIP_FILE, SQUAT_CLIP],
  [PLANK_CLIP_FILE, SQUAT_CLIP],
  [LOOSE_FILE, LOOSE],
  [NOT_A_PICTURE_FILE, NOT_A_PICTURE],
  [REMOVED_PICTURE_FILE, REMOVED_PICTURE],
  [REMOVED_CLIP_FILE, REMOVED_CLIP],
  [SQUAT_SMALL_FILE, SQUAT_SMALL],
  [SQUAT_TRACKED_FILE, SQUAT_TRACKED],
  [REMOVED_SMALL_FILE, REMOVED_SMALL],
  [REMOVED_TRACKED_FILE, REMOVED_TRACKED],
  [LATER_FILE, LATER],
]);
const store: LibraryMediaStore = { read: (file) => Promise.resolve(held.get(file) ?? null) };

const picture = (file: string) => ({ file, width: 720, height: 1280, bytes: 30_000, ground: "#D5D5D5" });
const clip = (file: string) => ({ file, width: 720, height: 1280, bytes: 188_000, seconds: 4 });
const withSmall = (file: string, small: string) => ({ ...picture(file), small: { file: small, width: 244, height: 432, bytes: 6_000 } });
const tracked = (file: string) => ({ file, width: 720, height: 1280, bytes: 20_000, points: null });

d("an exercise's picture and clip (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 3 });
  let app: App | undefined;
  let lock: ReservedSql | undefined;
  /** The rows as the seed published them, put back before the lock is let go. */
  const before = new Map<string, { entry: string; status: string }>();
  let cookies: Cookies = {};
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const media = (file: string, headers: Record<string, string> = {}, who: Cookies = cookies) =>
    api().inject({ method: "GET", url: `/v1/library/media/${file}`, remoteAddress: nextIp(), headers, cookies: who });

  beforeAll(async () => {
    await seed(url ?? "");
    await sql`DELETE FROM users WHERE email = 'library-media@example.com'`;
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), libraryMedia: withVoices(store) });
    const inject = (path: string, body: unknown) =>
      api().inject({ method: "POST", url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify(body) });
    expect((await inject("/v1/auth/register", { email: "library-media@example.com", password: PASSWORD, displayName: "Media Fixture" })).statusCode).toBe(201);
    const login = await inject("/v1/auth/login", { email: "library-media@example.com", password: PASSWORD });
    expect(login.statusCode).toBe(200);
    cookies = cookieMap(login);

    const own = await sql.reserve();
    lock = own;
    await own`SELECT pg_advisory_lock(hashtext('library:publish'))`;
    const rows = await own<{ slug: string; exercise_id: string; entry: string; status: string }[]>`
      SELECT e.slug, l.exercise_id, l.entry::text AS entry, l.status
      FROM library_exercises l JOIN exercises e ON e.id = l.exercise_id
      WHERE e.slug IN ('squat', 'plank', 'barbell_curl', 'calf_raise')`;
    const set = async (slug: string, change: Record<string, unknown>, status?: string) => {
      const row = rows.find((r) => r.slug === slug);
      if (row === undefined) throw new Error(`the seed published no ${slug}`);
      before.set(row.exercise_id, { entry: row.entry, status: row.status });
      await own`
        UPDATE library_exercises SET entry = entry || ${JSON.stringify(change)}::text::jsonb, status = ${status ?? row.status}
        WHERE exercise_id = ${row.exercise_id}`;
    };
    await set("squat", { picture: withSmall(SQUAT_PICTURE_FILE, SQUAT_SMALL_FILE), clip: clip(SQUAT_CLIP_FILE), tracked: tracked(SQUAT_TRACKED_FILE) });
    await set("plank", { picture: picture(PLANK_PICTURE_FILE), clip: clip(PLANK_CLIP_FILE) });
    // A removed exercise's picture is no longer sent: the curl stands in for one.
    await set("barbell_curl", { picture: withSmall(REMOVED_PICTURE_FILE, REMOVED_SMALL_FILE), clip: clip(REMOVED_CLIP_FILE), tracked: tracked(REMOVED_TRACKED_FILE) }, "removed");
    // The calf raise's voice named by nothing published, as an exercise's is before its page is written: every exercise recorded
    // may have its page one day (65c wrote the one this test used to name).
    await set("calf_raise", { voice: null });
  }, 120_000);

  afterAll(async () => {
    if (lock !== undefined) {
      for (const [id, was] of before) {
        await lock`UPDATE library_exercises SET entry = ${was.entry}::text::jsonb, status = ${was.status} WHERE exercise_id = ${id}`;
      }
      await lock`SELECT pg_advisory_unlock(hashtext('library:publish'))`;
      lock.release();
    }
    await sql`DELETE FROM users WHERE email = 'library-media@example.com'`;
    await app?.close();
    await sql.end();
  });

  describe("the worst thing: never another exercise's picture or clip", () => {
    it("each name sends exactly its own exercise's bytes, as what its ending says", async () => {
      for (const [file, bytes, type] of [
        [SQUAT_PICTURE_FILE, SQUAT_PICTURE, "image/webp"],
        [PLANK_PICTURE_FILE, PLANK_PICTURE, "image/webp"],
        [SQUAT_CLIP_FILE, SQUAT_CLIP, "video/mp4"],
        [SQUAT_SMALL_FILE, SQUAT_SMALL, "image/webp"],
        [SQUAT_TRACKED_FILE, SQUAT_TRACKED, "image/webp"],
      ] as const) {
        const res = await media(file);
        expect(res.statusCode, file).toBe(200);
        expect(res.rawPayload.equals(bytes), file).toBe(true);
        expect(res.headers["content-type"]).toBe(type);
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
      }
    });

    it("the plank's clip, whose file on the server holds the squat's clip (swapped), is never sent: 404", async () => {
      const res = await media(PLANK_CLIP_FILE);
      expect(res.statusCode).toBe(404);
      expect(res.rawPayload.includes(Buffer.from("the squat's own clip"))).toBe(false);
    });

    it("bytes are sent only when they are their name's sha256 and what its ending says", () => {
      expect(holdsItsName(named(SQUAT_PICTURE_FILE), SQUAT_PICTURE)).toBe(true);
      expect(holdsItsName(named(SQUAT_PICTURE_FILE), PLANK_PICTURE)).toBe(false);
      expect(holdsItsName(named(NOT_A_PICTURE_FILE), NOT_A_PICTURE)).toBe(false);
      expect(holdsItsName(named(`${SQUAT_PICTURE_FILE.slice(0, 64)}.mp4`), SQUAT_PICTURE)).toBe(false);
    });
  });

  describe("the address reads nothing else", () => {
    it("a file the server holds that no exercise names is 404", async () => {
      expect((await media(LOOSE_FILE)).statusCode).toBe(404);
    });

    it("a file nobody names is 404 to a phone that says it holds it, never 304", async () => {
      expect((await media(LOOSE_FILE, { "if-none-match": `"${LOOSE_FILE.slice(0, 64)}"` })).statusCode).toBe(404);
    });

    it("a removed exercise's picture and clip are 404, though the server holds them whole", async () => {
      expect(holdsItsName(named(REMOVED_PICTURE_FILE), REMOVED_PICTURE)).toBe(true);
      expect((await media(REMOVED_PICTURE_FILE)).statusCode).toBe(404);
      expect((await media(REMOVED_CLIP_FILE)).statusCode).toBe(404);
      expect(holdsItsName(named(REMOVED_SMALL_FILE), REMOVED_SMALL)).toBe(true);
      expect((await media(REMOVED_SMALL_FILE)).statusCode).toBe(404);
      expect((await media(REMOVED_TRACKED_FILE)).statusCode).toBe(404);
    });

    it("a name an exercise names that the server does not hold is 404 (the phone keeps the app's own picture)", async () => {
      held.delete(PLANK_PICTURE_FILE);
      try {
        expect((await media(PLANK_PICTURE_FILE)).statusCode).toBe(404);
      } finally {
        held.set(PLANK_PICTURE_FILE, PLANK_PICTURE);
      }
    });

    it("anything that is not a sha256 with .webp, .mp4 or .m4a is refused before anything is read", async () => {
      const hash = SQUAT_PICTURE_FILE.slice(0, 64);
      for (const bad of ["..%2F..%2Fpackage.json", "squat.webp", hash.toUpperCase() + ".webp", `${hash}.png`, `${hash}.webp.webp`, "how_squat_1.m4a", `${hash.slice(1)}.webp`]) {
        const res = await media(bad);
        expect(res.statusCode, bad).toBe(400);
        expect(res.json()).toMatchObject({ error: "validation_error" });
      }
    });

    it("a signed-out caller gets 401, never the bytes", async () => {
      const res = await media(SQUAT_PICTURE_FILE, {}, {});
      expect(res.statusCode).toBe(401);
      expect(res.rawPayload.includes(Buffer.from("the squat's own picture"))).toBe(false);
    });
  });

  describe("an exercise's own voice (53k): the real recordings, as the seed published them", () => {
    const voiceOf = readVoices();
    const squat = voiceOf("squat");

    it("the Library's entry names its own name and how-to, and each is sent whole, as sound", async () => {
      const [row] = await sql<{ voice: unknown }[]>`
        SELECT l.entry->'voice' AS voice FROM library_exercises l JOIN exercises e ON e.id = l.exercise_id WHERE e.slug = 'smith_machine_squat'`;
      expect(row?.voice).toEqual(voiceOf("smith_machine_squat"));
      for (const file of [squat?.name, squat?.howTo]) {
        const res = await media(file ?? "");
        expect(res.statusCode).toBe(200);
        expect(res.headers["content-type"]).toBe("audio/mp4");
        expect(`${sha(res.rawPayload)}.m4a`).toBe(file);
      }
    });

    it("a signed-out caller gets 401", async () => {
      expect((await media(squat?.howTo ?? "", {}, {})).statusCode).toBe(401);
    });

    it("a voice no published exercise names, and a removed one's, is 404 though the server holds it", async () => {
      const unpublished = voiceOf("calf_raise")?.howTo ?? "";
      expect(await withVoices(store).read(named(unpublished))).not.toBeNull();
      expect((await media(unpublished)).statusCode).toBe(404);
      expect((await media(voiceOf("barbell_curl")?.howTo ?? "")).statusCode).toBe(404);
    });
  });

  it("53m-i: the files named are kept in memory, and a publish is seen by the very next request", async () => {
    const own = lock;
    if (own === undefined) throw new Error("beforeAll did not take the publish lock");
    // Named by no exercise: refused, and the server now holds what the Library names in memory.
    expect((await media(LATER_FILE)).statusCode).toBe(404);
    const [squat] = await own<{ exercise_id: string }[]>`SELECT l.exercise_id FROM library_exercises l JOIN exercises e ON e.id = l.exercise_id WHERE e.slug = 'squat'`;
    if (squat === undefined) throw new Error("the seed published no squat");
    await own`UPDATE library_exercises SET entry = entry || ${JSON.stringify({ tracked: tracked(LATER_FILE) })}::text::jsonb WHERE exercise_id = ${squat.exercise_id}`;
    // A row changed with no publish is not read again: only a publish changes what the Library names.
    expect((await media(LATER_FILE)).statusCode).toBe(404);
    // A publish adds a copy (here the newest live copy again, so no phone's download changes): the next request reads again.
    const added: number[] = [];
    const publish = async () => {
      const [copy] = await own<{ version: number }[]>`
        INSERT INTO library_copies (channel, sha256, body)
        SELECT channel, sha256, body FROM library_copies WHERE channel = 'live' ORDER BY version DESC LIMIT 1
        RETURNING version`;
      if (copy !== undefined) added.push(copy.version);
    };
    const [was] = await own<{ status: string }[]>`SELECT status FROM library_exercises WHERE exercise_id = ${squat.exercise_id}`;
    try {
      await publish();
      const res = await media(LATER_FILE);
      expect(res.statusCode).toBe(200);
      expect(res.rawPayload.equals(LATER)).toBe(true);
      // The squat's picture and question picture as before are still sent; the removed curl's still are not.
      expect((await media(SQUAT_PICTURE_FILE)).statusCode).toBe(200);
      expect((await media(REMOVED_TRACKED_FILE)).statusCode).toBe(404);
      // And the other way (53m-i's review, T1): the squat removed by a publish, what was kept for it is never sent again, from the
      // very next request; a kept set that only ever grew would still send it.
      await own`UPDATE library_exercises SET status = 'removed' WHERE exercise_id = ${squat.exercise_id}`;
      await publish();
      expect((await media(LATER_FILE)).statusCode).toBe(404);
      expect((await media(SQUAT_PICTURE_FILE)).statusCode).toBe(404);
      expect((await media(SQUAT_SMALL_FILE)).statusCode).toBe(404);
    } finally {
      await own`UPDATE library_exercises SET status = ${was?.status ?? "live"} WHERE exercise_id = ${squat.exercise_id}`;
      for (const version of added) await own`DELETE FROM library_copies WHERE version = ${version}`;
    }
  });

  it("a phone that holds the file is told so (304), and a file is kept a year", async () => {
    const first = await media(SQUAT_PICTURE_FILE);
    expect(first.headers["etag"]).toBe(`"${SQUAT_PICTURE_FILE.slice(0, 64)}"`);
    expect(first.headers["cache-control"]).toBe("private, max-age=31536000, immutable");
    const again = await media(SQUAT_PICTURE_FILE, { "if-none-match": `W/"${SQUAT_PICTURE_FILE.slice(0, 64)}"` });
    expect(again.statusCode).toBe(304);
    expect(again.rawPayload.length).toBe(0);
  });
});

describe("the server's folder", () => {
  it("reads a file it holds and answers null for one it does not", async () => {
    const dir = mkdtempSync(join(tmpdir(), "aihg-media-"));
    try {
      writeFileSync(join(dir, SQUAT_PICTURE_FILE), SQUAT_PICTURE);
      const disk = createDiskMediaStore(dir);
      expect((await disk.read(named(SQUAT_PICTURE_FILE)))?.equals(SQUAT_PICTURE)).toBe(true);
      expect(await disk.read(named(PLANK_PICTURE_FILE))).toBeNull();
      expect(await createDiskMediaStore(join(dir, "no-such-folder")).read(named(SQUAT_PICTURE_FILE))).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

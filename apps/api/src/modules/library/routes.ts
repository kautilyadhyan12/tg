// The phone's one download of the Exercise Library (spec Part 2 §13.4, job 60b): GET /v1/library,
// for a signed-in person. The reply is the newest copy of the person's channel with its fingerprint;
// a phone that already holds that copy (If-None-Match) is answered 304 with no body. The list is
// one for the whole app, so there is nobody else's to refuse: a signed-out caller gets 401.
//
// A copy never changes, so its text is kept in memory by its number once it has been read and
// checked: a download costs two small reads and no parsing.
//
// An exercise's picture, clip (job 62a) and voice (53k): GET /v1/library/media/<sha256>.<webp|mp4|m4a>, for a signed-in person. Only a
// file a published exercise names is sent, and only when its bytes are the ones its name names; anything else is 404. Since 53m-i the
// files named are kept in memory and read again only after a publish: read on every request, the check went through every
// exercise's row, about 67 ms of the database's time a picture at 2000 exercises (measured 2026-12-18), and a phone scrolling
// the Library asks for one a card.
import type { FastifyInstance } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import { libraryMediaFileSchema, type LibraryMediaFile } from "@app/shared";
import { holdsItsName, mediaType, type LibraryMediaStore } from "./media.js";
import * as repo from "./repo.js";

const mediaParams = z.object({ file: libraryMediaFileSchema }).strict();

/** The copies kept in memory: the newest of each channel and the one before, a little over. */
const KEPT_COPIES = 4;

const etagOf = (fingerprint: string): string => `"${fingerprint}"`;

/** Whether an If-None-Match header names this ETag. Compared weakly, as RFC 9110 §13.1.2 says: a
 *  `W/` before a tag is ignored (a proxy that compresses may weaken it), and `*` matches any copy. */
export function holdsCopy(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined) return false;
  return ifNoneMatch
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""))
    .some((tag) => tag === "*" || tag === etag);
}

export function registerLibraryRoutes(app: FastifyInstance, deps: { sql: Sql; media: LibraryMediaStore }): void {
  const kept = new Map<number, string>();

  /** The files the Library names, as of the newest copy's number when they were read. */
  let named: { copy: number; files: Promise<Set<string>> } | null = null;
  /** Whether a published exercise names this file: from memory, read again once a publish has added a copy. The number is read
   *  before the rows, so the rows are never older than the number they are kept under. */
  async function namesMedia(file: LibraryMediaFile): Promise<boolean> {
    const copy = await repo.newestCopyNumber(deps.sql);
    if (named === null || named.copy !== copy) {
      const files = repo.namedMedia(deps.sql);
      const held = { copy, files };
      named = held;
      // A read that failed is not kept: the next request reads again.
      files.catch(() => {
        if (named === held) named = null;
      });
    }
    return (await named.files).has(file);
  }

  /** The checked text of one copy, from memory or from the database. */
  async function copyText(version: number): Promise<string> {
    const held = kept.get(version);
    if (held !== undefined) return held;
    const body = await repo.checkedCopyText(deps.sql, version);
    kept.set(version, body);
    while (kept.size > KEPT_COPIES) kept.delete(Math.min(...kept.keys()));
    return body;
  }

  app.get("/v1/library", { preHandler: [app.authenticate] }, async (req, reply) => {
    const userId = req.authUser?.id;
    if (userId === undefined) throw new Error("authenticate preHandler did not run");

    const newest = await repo.copyFor(deps.sql, userId);
    if (newest === null) {
      return reply.status(404).send({ error: "not_found", message: "the Exercise Library has not been published", requestId: req.id });
    }

    const etag = etagOf(newest.sha256);
    void reply.header("etag", etag).header("cache-control", "private, no-cache");
    if (holdsCopy(req.headers["if-none-match"], etag)) return reply.status(304).send();
    const body = await copyText(newest.version);
    return reply
      .status(200)
      .type("application/json; charset=utf-8")
      .send(`{"fingerprint":${JSON.stringify(newest.sha256)},"version":${String(newest.version)},"list":${body}}`);
  });

  app.get("/v1/library/media/:file", { preHandler: [app.authenticate] }, async (req, reply) => {
    const params = mediaParams.safeParse(req.params);
    if (!params.success) {
      return reply.status(400).send({ error: "validation_error", message: "file: invalid_format", requestId: req.id });
    }
    const { file } = params.data;
    const notHere = () => reply.status(404).send({ error: "not_found", message: "no such picture, clip or voice", requestId: req.id });

    if (!(await namesMedia(file))) return notHere();
    // A file never changes under its name, so a phone that holds it is told so before it is read.
    const etag = `"${file.slice(0, 64)}"`;
    if (holdsCopy(req.headers["if-none-match"], etag)) return reply.status(304).header("etag", etag).send();
    const bytes = await deps.media.read(file);
    if (bytes === null) return notHere();
    if (!holdsItsName(file, bytes)) {
      // The server's own fault (a broken or swapped file): never sent, and said so in the log by its name alone.
      req.log.error({ file }, "library media does not hold its name");
      return notHere();
    }
    return reply
      .status(200)
      .type(mediaType(file))
      .header("etag", etag)
      .header("cache-control", "private, max-age=31536000, immutable")
      .header("x-content-type-options", "nosniff")
      .send(bytes);
  });
}

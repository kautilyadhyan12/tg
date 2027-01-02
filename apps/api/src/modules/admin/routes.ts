// The admin page's addresses (ROADMAP Stage 2 item 14a-i; Kd, 2026-11-07: only his own account).
//
// Order (CLAUDE.md §4): who is asking and whether they are the admin, in one step, then the rate
// limit, then the handler. To everybody but the one account `ADMIN_USER_ID` names, signed in or
// not, every address here answers exactly as an address that does not exist: the router itself
// does not find these addresses for them (`adminCaller` below), so the reply, its headers and how
// the body is read are the not-found's own, and nothing tells a stranger the page is here.
import type { IncomingMessage } from "node:http";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import {
  adminBlockRequestSchema,
  adminBusinessesQuerySchema,
  adminClearLookRequestSchema,
  adminCloseRequestSchema,
  adminChangesQuerySchema,
  adminCodesQuerySchema,
  adminDayQuerySchema,
  adminLiftKeptRequestSchema,
  adminMakeCodesRequestSchema,
  adminPagesQuerySchema,
  adminPasswordRequestSchema,
  adminPeopleQuerySchema,
  adminPeopleSummaryQuerySchema,
  adminPersonDaysQuerySchema,
  adminSecondTrialRequestSchema,
  adminTrialDayRequestSchema,
  calendarDaySchema,
} from "@app/shared";
import { knownTimeZone } from "../timeZones/repo.js";
import type { AppConfig } from "../../config.js";
import type { RedisLike } from "../../redis.js";
import { accessClaimsOf } from "../auth/plugin.js";
import { activeUserInSession } from "../auth/repo.js";
import { createDualRateLimit, giveBackRateLimit } from "../auth/rateLimit.js";
import { argon2idHasher, type PasswordHasher } from "../auth/service.js";
import { ACCESS_COOKIE, verifyAccessTokenClaims } from "../auth/tokens.js";
import { DoorError, doorState, lock, makePassword, requireOpenDoor, UNAVAILABLE, unlock } from "./door.js";
import { parseOr400 } from "../orgs/posts/routes.js";
import * as blocks from "./blocks.js";
import * as businesses from "./businesses.js";
import * as closures from "./closures.js";
import { trialCodeHasher } from "../orgs/secondTrialCode.js";
import { createCodeBox } from "./codeBox.js";
import * as looks from "./looks.js";
import { AdminRefusal } from "./refusal.js";
import * as service from "./service.js";
import * as trialCodes from "./trialCodes.js";
import type { BillingDeps } from "../billing/service.js";
import type { LiveNewsSender } from "../live/news.js";
import { websiteServingOf } from "../orgs/gymPage/websiteRoutes.js";
import * as websites from "./websites.js";

export interface AdminRouteDeps {
  sql: Sql;
  redis: RedisLike;
  config: AppConfig;
  /** Tests pass a quick one; argon2id otherwise. */
  hasher?: PasswordHasher;
  now?: () => Date;
  /** The email to a business's owners when its website is taken down (Q6). */
  takeDownEmail: websites.TakeDownEmailSender;
  /** The email with the reason to a person Kd has blocked (14e). */
  blockedEmail: blocks.BlocksDeps["email"];
  /** The email with the reason to the owners of a business Kd has closed (14b). */
  closedEmail: closures.ClosuresDeps["email"];
  /** The companies a business's plan is paid through, which closing it stops. */
  billing: BillingDeps;
  news: LiveNewsSender;
}

/** The access token a raw request carries, as `accessClaimsOf` reads it: the Bearer header, else the cookie. */
function rawAccessToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (header !== undefined && header.startsWith("Bearer ")) return header.slice("Bearer ".length);
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at !== -1 && part.slice(0, at).trim() === ACCESS_COOKIE) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** "yes" for a request signed in as the admin, before routing: the admin addresses are found only
 *  for it. Its session is still checked by `adminOnly`. */
type Strategy = Parameters<FastifyInstance["addConstraintStrategy"]>[0];
type Stored = Parameters<ReturnType<Strategy["storage"]>["set"]>[1];
export function adminCallerStrategy(config: AppConfig): Strategy {
  return {
    name: "adminCaller",
    storage() {
      const held = new Map<unknown, Stored>();
      return {
        get: (value) => held.get(value) ?? null,
        set: (value, store) => {
          held.set(value, store);
        },
      };
    },
    deriveConstraint(req: IncomingMessage): string {
      const adminId = config.ADMIN_USER_ID;
      if (adminId === undefined || req.url === undefined || !req.url.startsWith("/v1/admin/")) return "no";
      const token = rawAccessToken(req);
      if (token === null || token === "") return "no";
      try {
        const claims = verifyAccessTokenClaims(token, config);
        return claims.userId === adminId && claims.familyId !== null ? "yes" : "no";
      } catch {
        return "no";
      }
    },
    mustMatchWhenDerived: false,
  };
}

/** The one account that may, from its live sign-in session; anybody else meets the not-found reply. */
export function adminOnly(deps: AdminRouteDeps) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    const adminId = deps.config.ADMIN_USER_ID;
    const claims = accessClaimsOf(req, deps.config);
    const userId =
      adminId === undefined || claims === null || claims.familyId === null || claims.userId !== adminId
        ? null
        : await activeUserInSession(deps.sql, claims.userId, claims.familyId);
    if (userId === null || userId !== adminId) {
      // The same words as an address that does not exist (app.ts's not-found handler), sent here so
      // the request ends here: nothing behind this check runs for anybody else.
      await reply.status(404).send({ error: "not_found", message: `Route ${req.method}:${req.url} not found`, requestId: req.id });
      return reply;
    }
    req.authUser = { id: userId, familyId: claims?.familyId ?? null };
    return undefined;
  };
}

function adminUserId(req: FastifyRequest): string {
  const id = req.authUser?.id;
  if (id === undefined) throw new Error("adminOnly did not run");
  return id;
}

function adminWho(req: FastifyRequest): { userId: string; familyId: string } {
  const familyId = req.authUser?.familyId ?? null;
  if (familyId === null) throw new Error("adminOnly lets in only a live session");
  return { userId: adminUserId(req), familyId };
}

const ONLY_ADMIN = { adminCaller: "yes" };

export function registerAdminRoutes(app: FastifyInstance, deps: AdminRouteDeps): void {
  app.addConstraintStrategy(adminCallerStrategy(deps.config));
  const admin = adminOnly(deps);
  // One person uses this page. Far past what he does by hand, and a stolen session can still not
  // read the whole list in a burst.
  const readLimit = createDualRateLimit({
    name: "admin_read",
    max: 120,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  const writeLimit = createDualRateLimit({
    name: "admin_write",
    max: 60,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  // A password is tried by hand: 5 wrong ones in 15 minutes is plenty for Kd and nothing for a
  // guesser. Only a wrong password uses a try: one that opens the door, a form refused before it was
  // checked, or a sign-in too old to try it, is given back (Kd's click-through: the right password
  // after a Lock was refused as "too many").
  const doorLimitOptions = {
    name: "admin_door",
    max: 5,
    ipMax: 20,
    windowMs: 15 * 60 * 1000,
    identifier: (req: FastifyRequest) => req.authUser?.id ?? null,
    redis: deps.redis,
    // A guess is never let through uncounted: with Redis down no password is checked at all.
    refuseWhenDown: { error: "admin_unavailable", message: UNAVAILABLE },
  };
  const doorLimit = createDualRateLimit(doorLimitOptions);
  const door = { sql: deps.sql, redis: deps.redis, config: deps.config, hasher: deps.hasher ?? argon2idHasher, now: deps.now ?? (() => new Date()) };
  const open = requireOpenDoor(door);
  const doorReply = async (reply: FastifyReply, run: () => Promise<unknown>) => {
    try {
      return await noStore(reply).status(200).send(await run());
    } catch (err) {
      if (err instanceof DoorError) return await reply.status(err.statusCode).send({ error: err.code, message: err.message, requestId: reply.request.id });
      throw err;
    }
  };
  /** A password try: the try is kept only when the password was wrong. */
  const tryPassword = async (req: FastifyRequest, reply: FastifyReply, run: (password: string) => Promise<unknown>) => {
    const body = parseOr400(adminPasswordRequestSchema, req.body, req, reply);
    if (body === null) {
      await giveBackRateLimit(doorLimitOptions, req);
      return reply;
    }
    const tried = { wrong: false };
    const sent = await doorReply(reply, async () => {
      try {
        return await run(body.password);
      } catch (err) {
        tried.wrong = err instanceof DoorError && err.code === "wrong_password";
        throw err;
      }
    });
    if (!tried.wrong) await giveBackRateLimit(doorLimitOptions, req);
    return sent;
  };
  // Nothing here is kept by a browser or anything between it and us.
  const noStore = (reply: FastifyReply): FastifyReply => reply.header("cache-control", "no-store");

  /** The door: whether a password is made, whether it is open and until when, and whether this
   *  sign-in is fresh enough to open it. */
  app.get("/v1/admin/door", { constraints: ONLY_ADMIN, preHandler: [admin, readLimit] }, async (req, reply) => doorReply(reply, () => doorState(door, req, adminWho(req))));

  /** The first password, from a fresh sign-in; it opens the door. */
  app.post("/v1/admin/door/password", { constraints: ONLY_ADMIN, preHandler: [admin, doorLimit] }, async (req, reply) =>
    tryPassword(req, reply, (password) => makePassword(door, reply, adminWho(req), password)),
  );

  /** A fresh sign-in and the password open the door for 12 hours. */
  app.post("/v1/admin/door/open", { constraints: ONLY_ADMIN, preHandler: [admin, doorLimit] }, async (req, reply) =>
    tryPassword(req, reply, (password) => unlock(door, reply, adminWho(req), password)),
  );

  /** Lock the page now. */
  app.post("/v1/admin/door/lock", { constraints: ONLY_ADMIN, preHandler: [admin, writeLimit] }, async (req, reply) => {
    await lock(door, reply, adminWho(req));
    return noStore(reply).status(200).send({ locked: true });
  });

  app.get("/v1/admin/people", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const query = parseOr400(adminPeopleQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await service.listPeople(deps, adminUserId(req), query));
  });

  /** The admin's own zone, from the browser, by today's name (item 42); one the database cannot read days in is read
   *  as UTC, and the answer's `zone` says so. */
  const readableZone = async (zone: string): Promise<string> => (await knownTimeZone(deps.sql, zone)) ?? "UTC";

  /** How many people have the app each way, and what AI has cost this month (14c). */
  app.get("/v1/admin/people/summary", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const query = parseOr400(adminPeopleSummaryQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await service.peopleSummary(deps, await readableZone(query.zone)));
  });

  /** A change's answer, or the words of the one the server would not make. */
  const changeReply = async (reply: FastifyReply, run: () => Promise<unknown>) => {
    try {
      return await noStore(reply).status(200).send(await run());
    } catch (err) {
      if (err instanceof AdminRefusal) return await noStore(reply).status(err.statusCode).send({ error: err.code, message: err.message, requestId: reply.request.id });
      throw err;
    }
  };

  const notFound = async (req: FastifyRequest, reply: FastifyReply) =>
    await reply.status(404).send({ error: "not_found", message: "Person not found", requestId: req.id });
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  /** One person's days (14a-ii): time in the app, meal scans, route plans and their cost. */
  app.get<{ Params: { id: string } }>("/v1/admin/people/:id/days", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return notFound(req, reply);
    const query = parseOr400(adminPersonDaysQuerySchema, req.query, req, reply);
    if (query === null) return;
    const days = await service.personDays(deps, {
      userId: req.params.id,
      zone: await readableZone(query.zone),
      dayZone: await knownTimeZone(deps.sql, query.dayZone),
      before: query.before ?? null,
      now: (deps.now ?? (() => new Date()))(),
    });
    return days === null ? notFound(req, reply) : noStore(reply).status(200).send(days);
  });

  /** Everyone who used the app on one day, each on their own day (14a-ii). */
  app.get<{ Params: { day: string } }>("/v1/admin/days/:day", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const day = parseOr400(calendarDaySchema, req.params.day, req, reply);
    if (day === null) return;
    const query = parseOr400(adminDayQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await service.dayPeople(deps, { day, zone: await readableZone(query.zone), from: Number(query.from ?? "0") }));
  });

  // ── BLOCK A PERSON, AND LET THEM BACK IN (14e) ──
  const blockDeps: blocks.BlocksDeps = {
    sql: deps.sql,
    log: app.log,
    email: deps.blockedEmail,
    webOrigin: deps.config.WEB_ORIGIN,
    news: deps.news,
    now: deps.now ?? (() => new Date()),
  };
  app.post<{ Params: { id: string } }>("/v1/admin/people/:id/block", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return notFound(req, reply);
    const body = parseOr400(adminBlockRequestSchema, req.body, req, reply);
    if (body === null) return;
    return changeReply(reply, () => blocks.blockPerson(blockDeps, adminUserId(req), req.params.id, body));
  });

  app.post<{ Params: { id: string } }>("/v1/admin/people/:id/unblock", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return notFound(req, reply);
    return changeReply(reply, () => blocks.unblockPerson(blockDeps, adminUserId(req), req.params.id));
  });

  /** A blocked person who deleted their account: their address, let back in. */
  app.post("/v1/admin/blocked-sign-ins/lift", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    const body = parseOr400(adminLiftKeptRequestSchema, req.body, req, reply);
    if (body === null) return;
    return changeReply(reply, () => blocks.liftKeptBlock(blockDeps, adminUserId(req), body.email));
  });

  // ── BUSINESS WEBSITES (Q6): find one, take it down, put it back ──
  const websiteDeps: websites.WebsitesDeps = {
    sql: deps.sql,
    log: app.log,
    email: deps.takeDownEmail,
    address: websiteServingOf(deps.config).address,
    now: deps.now ?? (() => new Date()),
  };
  const noWebsite = async (req: FastifyRequest, reply: FastifyReply) =>
    await reply.status(404).send({ error: "not_found", message: "Business website not found", requestId: req.id });

  app.get("/v1/admin/websites", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const query = parseOr400(adminPagesQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await websites.findWebsites(websiteDeps, query.q ?? ""));
  });

  app.post<{ Params: { id: string } }>("/v1/admin/websites/:id/take-down", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noWebsite(req, reply);
    const done = await websites.takeDown(websiteDeps, adminUserId(req), req.params.id);
    return done === null ? noWebsite(req, reply) : noStore(reply).status(200).send(done);
  });

  // Reports of business websites still to look at (Q6), and marking one done.
  app.get("/v1/admin/reports", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (_req, reply) =>
    noStore(reply).status(200).send(await websites.openReports(websiteDeps)),
  );
  app.post<{ Params: { id: string } }>("/v1/admin/reports/:id/done", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noWebsite(req, reply);
    return noStore(reply).status(200).send(await websites.reportDone(websiteDeps, adminUserId(req), req.params.id));
  });

  app.post<{ Params: { id: string } }>("/v1/admin/websites/:id/put-back", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noWebsite(req, reply);
    const done = await websites.putBack(websiteDeps, adminUserId(req), req.params.id);
    return done === null ? noWebsite(req, reply) : noStore(reply).status(200).send(done);
  });

  // ── BUSINESSES AND THEIR PLANS, AND THE FREE TRIAL CODES (14d) ──
  const now = deps.now ?? (() => new Date());
  const businessDeps: businesses.BusinessesDeps = { sql: deps.sql, log: app.log, now };
  const codeDeps: trialCodes.CodesDeps = { sql: deps.sql, now, box: createCodeBox(deps.config.JWT_SECRET), hash: trialCodeHasher(deps.config.JWT_SECRET) };
  const noSuch = async (req: FastifyRequest, reply: FastifyReply, what: string) =>
    await reply.status(404).send({ error: "not_found", message: `${what} not found`, requestId: req.id });

  app.get("/v1/admin/businesses", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const query = parseOr400(adminBusinessesQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await businesses.listBusinesses(businessDeps, query));
  });

  app.get("/v1/admin/businesses/summary", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (_req, reply) =>
    noStore(reply).status(200).send(await businesses.businessesSummary(businessDeps)),
  );

  /** One business's free trial: a new last day, or started again after it ended and it never paid. */
  app.post<{ Params: { id: string } }>("/v1/admin/businesses/:id/trial-day", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noSuch(req, reply, "Business");
    const body = parseOr400(adminTrialDayRequestSchema, req.body, req, reply);
    if (body === null) return;
    return changeReply(reply, async () => ({ business: await businesses.setTrialDay(businessDeps, adminUserId(req), req.params.id, body) }));
  });

  // ── CLOSE A BUSINESS AND OPEN IT AGAIN, AND THE "HAVE A LOOK" WARNINGS (14b) ──
  const closureDeps: closures.ClosuresDeps = { sql: deps.sql, log: app.log, email: deps.closedEmail, billing: deps.billing, news: deps.news, now };
  app.post<{ Params: { id: string } }>("/v1/admin/businesses/:id/close", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noSuch(req, reply, "Business");
    const body = parseOr400(adminCloseRequestSchema, req.body, req, reply);
    if (body === null) return;
    return changeReply(reply, () => closures.closeBusiness(closureDeps, adminUserId(req), req.params.id, body));
  });

  app.post<{ Params: { id: string } }>("/v1/admin/businesses/:id/open", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noSuch(req, reply, "Business");
    return changeReply(reply, () => closures.openBusiness(closureDeps, adminUserId(req), req.params.id));
  });

  app.get("/v1/admin/looks", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (_req, reply) =>
    noStore(reply).status(200).send(await looks.listLooks(businessDeps)),
  );

  app.post<{ Params: { id: string } }>("/v1/admin/looks/:id/clear", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noSuch(req, reply, "Business");
    const body = parseOr400(adminClearLookRequestSchema, req.body, req, reply);
    if (body === null) return;
    return changeReply(reply, () => looks.clearLook(businessDeps, adminUserId(req), req.params.id, body));
  });

  app.get("/v1/admin/trial-codes", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const query = parseOr400(adminCodesQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await trialCodes.listCodes(codeDeps, query.after));
  });

  /** Codes for a longer first free trial, for businesses only. */
  app.post("/v1/admin/trial-codes", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    const body = parseOr400(adminMakeCodesRequestSchema, req.body, req, reply);
    if (body === null) return;
    const zone = await readableZone(body.zone);
    return changeReply(reply, () => trialCodes.makeCodes(codeDeps, adminUserId(req), { ...body, zone }));
  });

  /** A code for one owner's second free trial. */
  app.post("/v1/admin/trial-codes/second", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    const body = parseOr400(adminSecondTrialRequestSchema, req.body, req, reply);
    if (body === null) return;
    return changeReply(reply, () => trialCodes.makeSecondTrial(codeDeps, adminUserId(req), body));
  });

  app.post<{ Params: { id: string } }>("/v1/admin/trial-codes/:id/cancel", { constraints: ONLY_ADMIN, preHandler: [admin, open, writeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return noSuch(req, reply, "Code");
    return changeReply(reply, async () => ({ code: await trialCodes.cancelCode(codeDeps, adminUserId(req), req.params.id) }));
  });

  /** What you did (14c): every change made here, newest first. */
  app.get("/v1/admin/changes", { constraints: ONLY_ADMIN, preHandler: [admin, open, readLimit] }, async (req, reply) => {
    const query = parseOr400(adminChangesQuerySchema, req.query, req, reply);
    if (query === null) return;
    return noStore(reply).status(200).send(await service.changes(deps, adminUserId(req), query.before));
  });
}

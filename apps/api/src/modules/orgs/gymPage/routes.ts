// A gym's own page (ROADMAP 20c-iv-a): the console's two routes behind sign-in, and the
// two public ones anybody with the link uses — no cookie, no sign-in.
//
// The public form is limited per internet address and per page, separately: people
// behind one phone carrier's address, or at one gym's wi-fi, share an address, and the
// robot check, not the address limit, is what stops robots. The page's allowance is
// spent only by sends that passed the robot check (`service.sendEnquiry`), so robots
// cannot use it up for the people after them.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import {
  addGymPagePhotoRequestSchema,
  ENQUIRY_WORDS,
  GYM_PAGE_MAX_PHOTOS,
  GYM_PAGE_PHOTO_MAX_BYTES,
  GYM_PAGE_SMALL_MAX_BYTES,
  gymEnquiryRequestSchema,
  inviteEnquiryRequestSchema,
  orderGymPagePhotosRequestSchema,
  REFERRAL_WORDS,
  referralCodeSchema,
  setGymPageLogoRequestSchema,
  setGymPageRequestSchema,
  websiteReportRequestSchema,
  websiteVisitRequestSchema,
} from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { orgParamsSchema } from "../schemas.js";
import { requireWritablePrivilege } from "../service.js";
import { spentBeforeTheBody } from "../spentBeforeTheBody.js";
import type { PhotoStore } from "./photoStore.js";
import type { RobotCheck } from "./robotCheck.js";
import * as referrals from "../referrals/service.js";
import * as service from "./service.js";
import { pageTurnedAwayKey } from "./service.js";
import { registerWebsiteRoutes, type WebsiteServing } from "./websiteRoutes.js";
import { reportWebsite, type ReportMail } from "./reports.js";
import { countVisit, websiteVisits } from "./visits.js";

/** The slug in a page's address: what `slugifyName` makes, and nothing else. */
const slugParamsSchema = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,100}$/) }).strict();

function parseOr400<S extends z.ZodType>(
  schema: S,
  value: unknown,
  req: FastifyRequest,
  reply: FastifyReply,
): z.output<S> | null {
  const parsed: z.ZodSafeParseResult<z.output<S>> = schema.safeParse(value);
  if (!parsed.success) {
    // Issue paths and codes only, never the value: it is somebody's name or number.
    void reply.status(400).send({
      error: "validation_error",
      message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; "),
      requestId: req.id,
    });
    return null;
  }
  return parsed.data;
}

function requireUserId(req: FastifyRequest): string {
  const userId = req.authUser?.id;
  if (userId === undefined) throw new Error("authenticate preHandler did not run");
  return userId;
}

/** A slug the schema refuses is the same 404 as a page that is off. */
const slugOf = (req: FastifyRequest): string | null => {
  const parsed = slugParamsSchema.safeParse(req.params);
  return parsed.success ? parsed.data.slug : null;
};

const ENQUIRY_PAGE_MAX = 120;
/** Of a page's 120 an hour, what one address may spend once the page has taken 60. */
const ENQUIRY_PAGE_ADDRESS_SHARE = 10;
const ENQUIRY_PAGE_BUSY_FROM = 60;
/** Failed robot checks one address may make at one page in an hour. */
const ENQUIRY_ROBOT_FAILS_MAX = 30;

const ENQUIRY_PAGE_WINDOW_S = 60 * 60;

/** Visits one address may add to one website in an hour (Q5): far over the new people one shared wi-fi sends to a business
 *  in an hour, so a script reloading a page adds at most this many. */
export const VISITS_PER_ADDRESS_PAGE = 30;
/** Visits one address may send to every website in an hour; past it, none is counted and none costs the database. */
export const VISITS_PER_ADDRESS = 600;
const VISIT_WINDOW_S = 60 * 60;

/** Report this page: posts from one address in an hour, and reports kept for one page in an hour. */
const REPORT_ADDRESS_MAX = 10;
const REPORT_PAGE_MAX = 30;
const REPORT_WINDOW_S = 60 * 60;

const notFound = (req: FastifyRequest, reply: FastifyReply): FastifyReply =>
  reply.status(404).send({ error: "page_not_found", message: ENQUIRY_WORDS.not_found, requestId: req.id });

export interface GymPageRouteDeps {
  sql: Sql;
  redis: RedisLike;
  robotCheck: RobotCheck;
  photos: PhotoStore;
  addressKey: Buffer | null;
  /** Tests move the clock (a special offer's last day, Q9-b); production uses the real one. */
  now?: () => Date;
  /** The business websites' own address and the built page they are written into (Q6). */
  website: WebsiteServing;
  /** Where a page's report is emailed (Q6). */
  reportMail: ReportMail;
  /** The lines Join may offer Pay online for now (Q7). */
  onlineJoin?: (gymId: string) => Promise<{ ids: ReadonlySet<string>; currency: string | null }>;
}

/** An invite link's code; one the schema refuses is the same 404 as one that is not there. */
const inviteParamsSchema = z.object({ code: referralCodeSchema }).strict();
/** Links that do not exist, an hour, from one address. */
const INVITE_MISSES_MAX = 600;

const inviteNotFound = (req: FastifyRequest, reply: FastifyReply): FastifyReply =>
  reply.status(404).send({ error: "invite_not_found", message: REFERRAL_WORDS.not_found, requestId: req.id });

const photoParamsSchema = z.object({ gymId: z.uuid(), photoId: z.uuid() }).strict();
const publicPhotoParamsSchema = slugParamsSchema.extend({ photoId: z.uuid() }).strict();
const logoParamsSchema = z.object({ gymId: z.uuid(), logoId: z.uuid() }).strict();
const publicLogoParamsSchema = slugParamsSchema.extend({ logoId: z.uuid() }).strict();

/** A photo's base64 with its small copy's (Q6), and JSON's own punctuation; the app's default body limit is small on purpose,
 *  so this door alone takes a photo. */
const PHOTO_BODY_LIMIT = Math.ceil(GYM_PAGE_PHOTO_MAX_BYTES / 3) * 4 + Math.ceil(GYM_PAGE_SMALL_MAX_BYTES / 3) * 4 + 1024;

/** A small copy sent with a photo or a logo (Q6), as bytes; null for none. */
const smallBytesOf = (base64: string | undefined): Uint8Array | null => (base64 === undefined ? null : new Uint8Array(Buffer.from(base64, "base64")));

/** How long a website's photo or logo is kept (Q14-a). Its address is its own for good: a new picture gets a new id, so a
 *  visitor's browser keeps it a year and never asks again. One the business removes, hides or switches off leaves the page
 *  at once, and its address answers nobody new. A cache many people share (Cloudflare, once the server moves: ROADMAP Stage 4
 *  item 30) keeps it five minutes only, until that job can clear one from it. */
const WEBSITE_PICTURE_KEPT = "public, max-age=31536000, s-maxage=300, immutable";

/** A photo is served as a picture and nothing else: its checked type, never sniffed,
 *  and no script or style can run from it. */
export function sendPhoto(reply: FastifyReply, file: service.PhotoFile, cache: string): FastifyReply {
  return reply
    .status(200)
    .header("content-type", file.contentType)
    .header("x-content-type-options", "nosniff")
    .header("content-security-policy", "default-src 'none'; sandbox")
    .header("cache-control", cache)
    .send(Buffer.from(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength));
}

export function registerGymPageRoutes(app: FastifyInstance, deps: GymPageRouteDeps): void {
  const pageDeps: service.GymPageDeps = {
    sql: deps.sql,
    now: deps.now ?? (() => new Date()),
    robotCheck: deps.robotCheck,
    photos: deps.photos,
    log: app.log,
    addressKey: deps.addressKey,
    pageAddress: deps.website.address,
    ...(deps.onlineJoin === undefined ? {} : { onlineJoin: deps.onlineJoin }),
  };

  const gate =
    (limit: (req: FastifyRequest, reply: FastifyReply) => Promise<void>) =>
    (req: FastifyRequest, reply: FastifyReply) =>
    async (): Promise<boolean> => {
      await limit(req, reply);
      return !reply.sent;
    };

  /** The console: a page opened, a page saved. */
  const readLimit = createDualRateLimit({
    name: "gym_page_read",
    max: 600,
    ipMax: 2000,
    windowMs: 60 * 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  const writeLimit = createDualRateLimit({
    name: "gym_page_write",
    max: 60,
    ipMax: 200,
    windowMs: 60 * 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  /** Anybody opening a page: by address alone. */
  const publicReadLimit = createDualRateLimit({
    name: "gym_page_public_read",
    max: 600,
    ipMax: 600,
    windowMs: 60 * 60 * 1000,
    identifier: () => null,
    redis: deps.redis,
  });
  /** The form: 60 messages an hour from one address to one page, and 600 from one address to
   *  every page together, spent only once the robot check passed. Per page, never one
   *  allowance for the whole app: a mobile carrier puts thousands of phones behind one
   *  address (the security pass over 20c, 2026-09-30). */
  const enquiryAddressLimitFor = (slug: string) =>
    createDualRateLimit({
      name: "gym_enquiry",
      max: 60,
      ipMax: 600,
      windowMs: 60 * 60 * 1000,
      identifier: (req) => `${slug}:${req.ip}`,
      redis: deps.redis,
    });
  /** Invite pages opened: 600 an hour of one link from one address, and 6,000 an hour of
   *  one business's links together from one address. Per link and per business, never one
   *  allowance for the whole app: a mobile carrier puts thousands of phones behind one
   *  address, and one person reloading a page must not close every business's invite there
   *  (round one of 20e-ii-a, H3). A code is 80 random bits, so guessing one is out of reach
   *  either way. The form spends only the page form's own limits, counted against the
   *  business. */
  const inviteReadLimit = createDualRateLimit({
    name: "referral_invite_read",
    max: 600,
    ipMax: null,
    windowMs: 60 * 60 * 1000,
    identifier: (req) => {
      const parsed = inviteParamsSchema.safeParse(req.params);
      return parsed.success ? `${parsed.data.code}:${req.ip}` : null;
    },
    redis: deps.redis,
  });
  /** The business a request's link belongs to, once it is found: the address is counted
   *  per business from then on, so links that do not exist never spend a real one's. */
  const inviteGym = new WeakMap<FastifyRequest, string>();
  const inviteAddressLimit = createDualRateLimit({
    name: "referral_invite_read",
    max: 6000,
    windowMs: 60 * 60 * 1000,
    identifier: () => null,
    ipScope: (req) => inviteGym.get(req) ?? null,
    redis: deps.redis,
  });
  /** Links that do not exist: 600 an hour from one address, then refused as too many, so
   *  guessing stays capped. Counted apart from every real link, which a flood of made-up
   *  ones never closes (the security pass over item 20, L1); each costs one look-up of the
   *  code's own index. Redis down: a plain 404, as the other limits let through. */
  const missed = async (req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> => {
    const misses = await deps.redis.incrWithTtl(`rl:referral_invite_miss:ip:${req.ip}`, 60 * 60);
    if (misses !== null && misses > INVITE_MISSES_MAX) {
      return reply.status(429).send({ error: "rate_limited", message: "Too many attempts. Please try again later.", requestId: req.id });
    }
    return inviteNotFound(req, reply);
  };
  /** The invite form, once its link is found: 3,000 an hour from one address for one
   *  business. Far over what people at one shared address send; the page form's own limits
   *  follow, counted against the business. */
  const inviteFormLimit = createDualRateLimit({
    name: "referral_invite_form",
    max: 3000,
    ipMax: 3000,
    windowMs: 60 * 60 * 1000,
    identifier: () => null,
    ipScope: (req) => inviteGym.get(req) ?? null,
    redis: deps.redis,
  });
  /** …and 120 messages an hour to one page, counted only once the robot check passed. Once
   *  the page has taken half its hour, one address may take only 10 of it: nobody can keep a
   *  gym's page "busy" alone, and a quiet page never refuses people sharing one address (the
   *  security pass over 20c, 2026-09-30). A refusal is counted for the gym's Leads page.
   *  Redis down: let it through with a log, as the address limit does. */
  const pageRoom = (req: FastifyRequest, slug: string) => async (): Promise<boolean> => {
    const taken = Number((await deps.redis.get(`rl:gym_enquiry_page:${slug}`)) ?? "0");
    const share = await deps.redis.incrWithTtl(`rl:gym_enquiry_page_addr:${slug}:${req.ip}`, ENQUIRY_PAGE_WINDOW_S);
    const busy = taken >= ENQUIRY_PAGE_BUSY_FROM && share !== null && share > ENQUIRY_PAGE_ADDRESS_SHARE;
    const count = busy ? null : await deps.redis.incrWithTtl(`rl:gym_enquiry_page:${slug}`, ENQUIRY_PAGE_WINDOW_S);
    if (!busy && (count === null || share === null)) {
      req.log.warn({ event: "ratelimit.open_redis_down", limiter: "gym_enquiry_page" }, "rate limiter failing open (Redis unavailable)");
      return true;
    }
    const room = !busy && count !== null && count <= ENQUIRY_PAGE_MAX;
    if (!room) await deps.redis.incrWithTtl(pageTurnedAwayKey(slug), ENQUIRY_PAGE_WINDOW_S);
    return room;
  };
  /** A page's robot checks that failed from one address: past 30 an hour, that address is
   *  refused at that page before the check is asked again. Real people there are never
   *  counted, and another gym's page is not touched. */
  const robotKey = (req: FastifyRequest, slug: string) => `rl:gym_enquiry_robot:${slug}:${req.ip}`;
  const robotRoom = (req: FastifyRequest, reply: FastifyReply, slug: string) => async (): Promise<boolean> => {
    const failed = Number((await deps.redis.get(robotKey(req, slug))) ?? "0");
    if (failed < ENQUIRY_ROBOT_FAILS_MAX) return true;
    await reply.status(429).send({ error: "rate_limited", message: "Too many attempts. Please try again later.", requestId: req.id });
    return false;
  };
  const robotFailed = (req: FastifyRequest, slug: string) => async (): Promise<void> => {
    await deps.redis.incrWithTtl(robotKey(req, slug), ENQUIRY_PAGE_WINDOW_S);
  };
  /** Adding, removing and moving photos. Each photo is its own request, so swapping a full page is every photo removed, as many
   *  added, and one order. An hour allows one person three such swaps, across every gym they own, and an address three such
   *  people (a co-working space, a carrier's gateway). */
  const fullPageSwap = 2 * GYM_PAGE_MAX_PHOTOS + 1;
  const photoWriteLimit = createDualRateLimit({
    name: "gym_page_photo_write",
    max: 3 * fullPageSwap,
    ipMax: 1000,
    windowMs: 60 * 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  /** A page opened is its photos fetched too, up to 53 of them: 6,000 an hour is 113 of the fullest pages for one address. */
  const publicPhotoLimit = createDualRateLimit({
    name: "gym_page_public_photo",
    max: 6000,
    ipMax: 6000,
    windowMs: 60 * 60 * 1000,
    identifier: () => null,
    redis: deps.redis,
  });
  const signedIn = { preHandler: [app.authenticate] };

  app.get("/v1/orgs/:gymId/page", signedIn, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const page = await service.getGymPage(pageDeps, requireUserId(req), params.gymId, gate(readLimit)(req, reply));
    if (page === null) return;
    return reply.status(200).send({ page });
  });

  app.put("/v1/orgs/:gymId/page", signedIn, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(setGymPageRequestSchema, req.body, req, reply);
    if (body === null) return;
    const page = await service.setGymPage(pageDeps, requireUserId(req), params.gymId, body, gate(writeLimit)(req, reply));
    if (page === null) return;
    return reply.status(200).send({ page });
  });

  // ── PHOTOS (20c-iv-b) ──

  /** A photo of up to 2 MB arrives as about 2.8 MB of base64: who is asking, whether they
   *  may, and the limit are settled before it is read, or a stranger's would be. The
   *  service checks the privilege again; the limit is spent here once. */
  const mayAddPhoto = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    await requireWritablePrivilege(pageDeps, params.gymId, requireUserId(req), "org.manage");
    await photoWriteLimit(req, reply);
  };

  app.post("/v1/orgs/:gymId/page/photos", { bodyLimit: PHOTO_BODY_LIMIT, onRequest: [app.authenticate, mayAddPhoto] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(addGymPagePhotoRequestSchema, req.body, req, reply);
    if (body === null) return;
    const bytes = new Uint8Array(Buffer.from(body.contentBase64, "base64"));
    const photo = await service.addPhoto(pageDeps, requireUserId(req), params.gymId, bytes, smallBytesOf(body.smallBase64), body.uploadKey, body.place, spentBeforeTheBody);
    if (photo === null) return;
    return reply.status(201).send({ photo });
  });

  app.put("/v1/orgs/:gymId/page/photos/order", signedIn, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(orderGymPagePhotosRequestSchema, req.body, req, reply);
    if (body === null) return;
    const photos = await service.orderPhotos(pageDeps, requireUserId(req), params.gymId, body.photos, gate(photoWriteLimit)(req, reply));
    if (photos === null) return;
    return reply.status(200).send({ photos });
  });

  app.delete("/v1/orgs/:gymId/page/photos/:photoId", signedIn, async (req, reply) => {
    const params = parseOr400(photoParamsSchema, req.params, req, reply);
    if (params === null) return;
    const photos = await service.removePhoto(pageDeps, requireUserId(req), params.gymId, params.photoId, gate(photoWriteLimit)(req, reply));
    if (photos === null) return;
    return reply.status(200).send({ photos });
  });

  app.get("/v1/orgs/:gymId/page/photos/:photoId", signedIn, async (req, reply) => {
    const params = parseOr400(photoParamsSchema, req.params, req, reply);
    if (params === null) return;
    const file = await service.staffPhoto(pageDeps, requireUserId(req), params.gymId, params.photoId, gate(readLimit)(req, reply));
    if (file === null) return;
    return sendPhoto(reply, file, "private, no-store");
  });

  // A photo, and its small copy (Q6): what a phone's screen and a shared link's preview show.
  for (const small of [false, true]) {
    app.get(`/v1/public/gyms/:slug/photos/:photoId${small ? "/small" : ""}`, async (req, reply) => {
      await publicPhotoLimit(req, reply);
      if (reply.sent) return;
      const parsed = publicPhotoParamsSchema.safeParse(req.params);
      if (!parsed.success) return notFound(req, reply);
      const file = await service.publicPhoto(pageDeps, parsed.data.slug, parsed.data.photoId, small);
      return sendPhoto(reply, file, WEBSITE_PICTURE_KEPT);
    });
  }

  // ── THE LOGO (Q2) ──

  /** A new logo: through the photos' own door, gate and allowance, settled before its bytes are read. */
  app.put("/v1/orgs/:gymId/page/logo", { bodyLimit: PHOTO_BODY_LIMIT, onRequest: [app.authenticate, mayAddPhoto] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(setGymPageLogoRequestSchema, req.body, req, reply);
    if (body === null) return;
    const bytes = new Uint8Array(Buffer.from(body.contentBase64, "base64"));
    const logo = await service.setLogo(pageDeps, requireUserId(req), params.gymId, bytes, smallBytesOf(body.smallBase64), spentBeforeTheBody);
    if (logo === null) return;
    return reply.status(200).send({ logo });
  });

  app.delete("/v1/orgs/:gymId/page/logo", signedIn, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.removeLogo(pageDeps, requireUserId(req), params.gymId, gate(photoWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send({ logo: null });
  });

  app.get("/v1/orgs/:gymId/page/logo/:logoId", signedIn, async (req, reply) => {
    const params = parseOr400(logoParamsSchema, req.params, req, reply);
    if (params === null) return;
    const file = await service.staffLogo(pageDeps, requireUserId(req), params.gymId, params.logoId, gate(readLimit)(req, reply));
    if (file === null) return;
    return sendPhoto(reply, file, "private, no-store");
  });

  for (const small of [false, true]) {
    app.get(`/v1/public/gyms/:slug/logo/:logoId${small ? "/small" : ""}`, async (req, reply) => {
      await publicPhotoLimit(req, reply);
      if (reply.sent) return;
      const parsed = publicLogoParamsSchema.safeParse(req.params);
      if (!parsed.success) return notFound(req, reply);
      const file = await service.publicLogo(pageDeps, parsed.data.slug, parsed.data.logoId, small);
      return sendPhoto(reply, file, WEBSITE_PICTURE_KEPT);
    });
  }

  app.get("/v1/public/gyms/:slug", async (req, reply) => {
    await publicReadLimit(req, reply);
    if (reply.sent) return;
    const slug = slugOf(req);
    if (slug === null) return notFound(req, reply);
    const page = await service.publicPage(pageDeps, slug);
    return reply.status(200).header("cache-control", "no-store").send({ page });
  });

  // ── WHERE VISITORS CAME FROM (Q4 with Q5) ──
  // Sent by the website once it is on the screen. The same empty answer for every slug, a website that is off or not there
  // included, counted or not, so it says nothing about which businesses exist. One address counts at most 30 an hour to
  // one website and 600 to all; past either nothing is written. Redis down: counted, with a log, as the other limits let
  // through.
  const visitRoom = async (req: FastifyRequest, slug: string): Promise<boolean> => {
    const all = await deps.redis.incrWithTtl(`rl:website_visit:ip:${req.ip}`, VISIT_WINDOW_S);
    if (all !== null && all > VISITS_PER_ADDRESS) return false;
    const one = await deps.redis.incrWithTtl(`rl:website_visit:${slug}:${req.ip}`, VISIT_WINDOW_S);
    if (all === null || one === null) {
      req.log.warn({ event: "ratelimit.open_redis_down", limiter: "website_visit" }, "rate limiter failing open (Redis unavailable)");
      return true;
    }
    return one <= VISITS_PER_ADDRESS_PAGE;
  };
  app.post("/v1/public/gyms/:slug/visits", { bodyLimit: 1024 }, async (req, reply) => {
    const body = parseOr400(websiteVisitRequestSchema, req.body ?? {}, req, reply);
    if (body === null) return;
    const slug = slugOf(req);
    if (slug !== null && (await visitRoom(req, slug))) await countVisit(deps.sql, slug, body.from, pageDeps.now());
    return reply.status(204).header("cache-control", "no-store").send();
  });
  app.get("/v1/orgs/:gymId/page/visits", signedIn, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const visits = await websiteVisits(pageDeps, requireUserId(req), params.gymId, gate(readLimit)(req, reply));
    if (visits === null) return;
    return reply.status(200).header("cache-control", "no-store").send({ visits });
  });

  app.post("/v1/public/gyms/:slug/enquiries", async (req, reply) => {
    const slug = slugOf(req);
    if (slug === null) return notFound(req, reply);
    const body = parseOr400(gymEnquiryRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await service.sendEnquiry(pageDeps, slug, body, {
      robotRoom: robotRoom(req, reply, slug),
      robotFailed: robotFailed(req, slug),
      address: gate(enquiryAddressLimitFor(slug))(req, reply),
      page: pageRoom(req, slug),
    });
    if (done === null) return;
    return reply.status(202).send({ received: true });
  });

  // ── REPORT THIS PAGE (Q6) ──
  // Ten an hour from one address, counted for every post before the robot check is asked: one address spends only its own.
  // Thirty an hour to one page from everybody, spent only by a report that passed the robot check and is kept, so robots and
  // the business itself cannot use the page's up for the people who come after (round one of Q6, H1; the enquiry form's
  // order, the security pass over 20c). Redis down: let it through with a log, as the address limit does.
  const reportAddressLimit = createDualRateLimit({
    name: "website_report",
    max: REPORT_ADDRESS_MAX,
    ipMax: REPORT_ADDRESS_MAX,
    windowMs: REPORT_WINDOW_S * 1000,
    identifier: () => null,
    redis: deps.redis,
  });
  const reportPageRoom = (req: FastifyRequest, slug: string) => async (): Promise<boolean> => {
    const count = await deps.redis.incrWithTtl(`rl:website_report_page:${slug}`, REPORT_WINDOW_S);
    if (count === null) {
      req.log.warn({ event: "ratelimit.open_redis_down", limiter: "website_report_page" }, "rate limiter failing open (Redis unavailable)");
      return true;
    }
    return count <= REPORT_PAGE_MAX;
  };
  app.post("/v1/public/gyms/:slug/reports", async (req, reply) => {
    const slug = slugOf(req);
    if (slug === null) return notFound(req, reply);
    const body = parseOr400(websiteReportRequestSchema, req.body, req, reply);
    if (body === null) return;
    await reportAddressLimit(req, reply);
    if (reply.sent) return;
    const done = await reportWebsite(pageDeps, deps.reportMail, slug, body, {
      robotRoom: robotRoom(req, reply, slug),
      robotFailed: robotFailed(req, slug),
      page: reportPageRoom(req, slug),
    });
    if (done === null) return;
    return reply.status(202).send({ received: true });
  });

  // ── THE WEBSITE ITSELF, ON ITS OWN ADDRESS (Q6) ──
  registerWebsiteRoutes(app, { pageDeps, serving: deps.website, redis: deps.redis });

  // ── A MEMBER'S INVITE LINK (20e-ii-a): every business has this page, its own page or not ──

  app.get("/v1/public/invites/:code", async (req, reply) => {
    await inviteReadLimit(req, reply);
    if (reply.sent) return;
    const parsed = inviteParamsSchema.safeParse(req.params);
    if (!parsed.success) return inviteNotFound(req, reply);
    const found = await referrals.liveInvite(deps.sql, parsed.data.code);
    if (found === null) return missed(req, reply);
    inviteGym.set(req, found.gymId);
    if (!(await gate(inviteAddressLimit)(req, reply)())) return;
    const invite = await referrals.publicInvite({ sql: deps.sql, now: pageDeps.now, robotCheckKey: deps.robotCheck.siteKey, pageAddress: deps.website.address }, parsed.data.code);
    return reply.status(200).header("cache-control", "no-store").send({ invite });
  });

  // The invite page's form: the business's page form, under the same limits, counted
  // against the same business. The invite is found again here, and asked again in the
  // write's own transaction.
  app.post("/v1/public/invites/:code/enquiries", async (req, reply) => {
    const parsed = inviteParamsSchema.safeParse(req.params);
    if (!parsed.success) return inviteNotFound(req, reply);
    const body = parseOr400(inviteEnquiryRequestSchema, req.body, req, reply);
    if (body === null) return;
    const invite = await referrals.liveInvite(deps.sql, parsed.data.code);
    if (invite === null) return missed(req, reply);
    inviteGym.set(req, invite.gymId);
    await inviteFormLimit(req, reply);
    if (reply.sent) return;
    const done = await service.takeEnquiry(
      pageDeps,
      body,
      {
        robotRoom: robotRoom(req, reply, invite.slug),
        robotFailed: robotFailed(req, invite.slug),
        address: gate(enquiryAddressLimitFor(invite.slug))(req, reply),
        page: pageRoom(req, invite.slug),
      },
      async () => {
        const now = await referrals.liveInvite(deps.sql, parsed.data.code);
        return now === null ? null : { gymId: now.gymId, country: now.country, timezone: now.timezone, referrerId: now.referrerId };
      },
    );
    if (done === null) return;
    return reply.status(202).send({ received: true });
  });
}

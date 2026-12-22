// THE BUSINESS WEBSITES ON THEIR OWN ADDRESS (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12: `kwazo.fyi`, never getkwazo.com,
// so a warning one business brings on its page never reaches the console, the app, sign-in or payments).
//
// The websites' own server (`infra/Caddyfile.selfhost`) sends each page here: `kwazo.fyi/{slug}` is the built page
// (`apps/web/gym.html`, read from the folder the website is served from) with the business's name, words and picture
// written into its head, the page itself drawn in its body (`websiteDrawing.ts`) and its data after it (`websiteHead.ts`),
// and its list of pages for Google and its robots.txt are here too. These answer only on the websites' own address once the server has one: a business's page is
// never served on the api's.
//
// A page that is off, taken down or not there answers 404 with "Page not available", so Google drops it. The server that
// cannot read the built page, or fails, answers 5xx, and the websites' server then sends the built page as it is: the
// website opens as it did before Q6, without its preview.
import { readFile } from "node:fs/promises";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../../config.js";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { OrgsError } from "../service.js";
import * as repo from "./repo.js";
import * as service from "./service.js";
import { drawnWebsite, readDrawing, visitorLocale, withDrawing } from "./websiteDrawing.js";
import { websiteHtml, websitePageData, websiteRobots, websiteSitemap, type WebsiteAddresses } from "./websiteHead.js";

/** How the websites are served (config, Q6). */
export interface WebsiteServing {
  /** The websites' own address (`https://kwazo.fyi`), or null where the server has none. */
  origin: string | null;
  /** The built page the head is written into, or null where the server has none. */
  pageFile: string | null;
  /** In production a page is only ever served on the websites' own address. */
  production: boolean;
  /** A website's own address. */
  address: (slug: string) => string;
}

/** How this server serves the websites: on `PAGES_ORIGIN` where it has one, with `WEBSITE_PAGE_FILE` written into; a
 *  website's address is `{PAGES_ORIGIN}/{slug}` there, and the console's own `/gyms/{slug}` where there is none. */
export function websiteServingOf(config: Pick<AppConfig, "PAGES_ORIGIN" | "WEBSITE_PAGE_FILE" | "NODE_ENV" | "WEB_ORIGIN">): WebsiteServing {
  const origin = config.PAGES_ORIGIN ?? null;
  return {
    origin,
    pageFile: config.WEBSITE_PAGE_FILE ?? null,
    production: config.NODE_ENV === "production",
    address: (slug) => (origin === null ? `${config.WEB_ORIGIN}/gyms/${slug}` : `${origin}/${slug}`),
  };
}

/** The built page; null when it is not there (a server that has not got the website yet). */
async function builtPage(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT") return null;
    throw err;
  }
}

/** The most pages one list for Google holds (the sitemaps protocol's own limit). */
const SITEMAP_MOST = 50_000;

const slugSchema = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,100}$/) }).strict();
const querySchema = z.looseObject({ embed: z.string().optional() });

export function registerWebsiteRoutes(
  app: FastifyInstance,
  deps: { pageDeps: service.GymPageDeps; serving: WebsiteServing; redis: RedisLike },
): void {
  const { serving } = deps;
  const host = serving.origin === null ? null : new URL(serving.origin).host;
  /** Whether this request came in on the websites' own address: in production, only that; elsewhere, where the server has
   *  no such address, any (a laptop's walk). Read from the Host header Caddy passes through as the visitor sent it, never
   *  X-Forwarded-Host, which `trustProxy` would let anybody reaching the api directly set (round one of Q6, L1). */
  const onWebsitesAddress = (req: FastifyRequest): boolean => (host === null ? !serving.production : req.headers.host === host);
  const notHere = (req: FastifyRequest, reply: FastifyReply): FastifyReply =>
    reply.status(404).send({ error: "not_found", message: `Route ${req.method}:${req.url} not found`, requestId: req.id });

  // Each visitor is one page, and a link's preview one more; a phone network's one address carries many people, and the
  // apps' preview readers come from a few addresses of their own. The app-wide floor is under it.
  const pageLimit = createDualRateLimit({
    name: "website_page",
    max: 6000,
    ipMax: 6000,
    windowMs: 60 * 60 * 1000,
    identifier: () => null,
    redis: deps.redis,
  });

  /** The page's own addresses: the page, and its pictures, all on the websites' address (the request's own on a laptop). */
  const addressesFor = (req: FastifyRequest, slug: string): WebsiteAddresses => {
    const base = serving.origin ?? `${req.protocol}://${req.host}`;
    const pictures = `${base}/v1/public/gyms/${slug}`;
    return {
      page: serving.address(slug),
      photo: (photoId, small) => `${pictures}/photos/${photoId}${small ? "/small" : ""}`,
      logo: (logoId, small) => `${pictures}/logo/${logoId}${small ? "/small" : ""}`,
    };
  };

  // The file that draws the websites, read before the first visitor comes. Nothing about it stops the server from starting.
  app.addHook("onReady", async () => {
    const { pageFile } = serving;
    if (pageFile === null) return;
    try {
      const template = await builtPage(pageFile);
      if (template !== null) await readDrawing(template, pageFile, app.log);
    } catch (err) {
      app.log.error({ err }, "the websites' built page could not be read as the server started");
    }
  });

  app.get("/v1/public/pages/:slug", async (req, reply) => {
    if (!onWebsitesAddress(req)) return notHere(req, reply);
    await pageLimit(req, reply);
    if (reply.sent) return;
    const { pageFile } = serving;
    const template = pageFile === null ? null : await builtPage(pageFile);
    if (pageFile === null || template === null) return reply.status(503).header("cache-control", "no-store").send({ error: "website_unavailable", requestId: req.id });
    const params = slugSchema.safeParse(req.params);
    const query = querySchema.safeParse(req.query);
    const embed = query.success && query.data.embed === "1";
    let page = null;
    if (params.success) {
      try {
        page = await service.publicPage(deps.pageDeps, params.data.slug);
      } catch (err) {
        if (!(err instanceof OrgsError) || err.statusCode !== 404) throw err;
      }
    }
    const head = websiteHtml(template, page, addressesFor(req, params.success ? params.data.slug : ""), embed);
    let html = head;
    if (params.success) {
      const { slug } = params.data;
      const drawn = { at: deps.pageDeps.now().toISOString(), locale: visitorLocale(req.headers["accept-language"]), embedded: embed };
      const drawing = await drawnWebsite(template, pageFile, { slug, page, drawn }, req.log);
      html = websitePageData(head, slug, page, drawing === null ? null : drawn);
      if (drawing !== null) html = withDrawing(html, drawing);
    }
    return reply
      .status(page === null ? 404 : 200)
      .header("content-type", "text/html; charset=utf-8")
      // Never kept, as the data inside it never is on its own (Q14-a): Back, or a tab opened again, would otherwise show
      // the browser's old copy, with an offer that has ended or a price since changed.
      .header("cache-control", "no-store")
      .header("x-content-type-options", "nosniff")
      .header("referrer-policy", "strict-origin-when-cross-origin")
      // A business's own website may frame the form alone (`?embed=1`); nothing else frames a page.
      .header("content-security-policy", embed ? "frame-ancestors *" : "frame-ancestors 'none'")
      .send(html);
  });

  app.get("/v1/public/sitemap.xml", async (req, reply) => {
    if (!onWebsitesAddress(req)) return notHere(req, reply);
    await pageLimit(req, reply);
    if (reply.sent) return;
    const origin = serving.origin ?? `${req.protocol}://${req.host}`;
    const pages = await repo.liveWebsites(deps.pageDeps.sql, SITEMAP_MOST);
    return reply.status(200).header("content-type", "application/xml; charset=utf-8").header("cache-control", "public, max-age=3600").send(websiteSitemap(origin, pages));
  });

  app.get("/v1/public/robots.txt", async (req, reply) => {
    if (!onWebsitesAddress(req)) return notHere(req, reply);
    const origin = serving.origin ?? `${req.protocol}://${req.host}`;
    return reply.status(200).header("content-type", "text/plain; charset=utf-8").header("cache-control", "public, max-age=3600").send(websiteRobots(origin));
  });
}

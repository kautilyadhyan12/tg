// A BUSINESS'S LINKS ON ITS WEBSITE (ROADMAP Stage 2 item 29, Q9-a; spec Part 3 §16.11).
//
// The worst thing a link on a business's website could do is send a visitor somewhere harmful. So a link to Instagram,
// Facebook, TikTok or YouTube is kept only as that service's own address, rebuilt here from the part that names the page:
// the service's own host, the page's own path, and nothing else. No query is kept (an address that bounces visitors on
// to another site carries the other site there: `l.php?u=`, `redirect?q=`), nor a name or password before the host, nor a
// port. The business's own website is any proper https address of a public host, kept the same way, with nothing after a
// "?": never one that goes through another site first (a link copied from a post or a search: `l.facebook.com`,
// `google.com/url`), nor a social media page, which has its own box. The console reads a typed link with this, the server
// reads it again before keeping it, and the public page draws only a link this reads back unchanged.
import { z } from "zod";
import { isPaymentAddress, PAYMENT_DETAILS_WORDS } from "./paymentDetails.js";

export const GYM_PAGE_LINKS = ["instagram", "facebook", "tiktok", "youtube", "website"] as const;
export const gymPageLinkSchema = z.enum(GYM_PAGE_LINKS);
export type GymPageLink = z.infer<typeof gymPageLinkSchema>;
export const GYM_PAGE_LINK_WORDS: Record<GymPageLink, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  website: "Website",
};
/** The longest link typed or kept. */
export const GYM_PAGE_LINK_MAX_CHARS = 300;

/** Why a typed link is not kept. */
export type PageLinkProblem = "not_this_service" | "no_page" | "not_a_website" | "short_link" | "redirect" | "social_link" | "payment_link";
/** A typed link read: the address kept (null for an empty box), or why it is not. */
export type PageLinkReading = { ok: true; url: string | null } | { ok: false; problem: PageLinkProblem };

type Service = Exclude<GymPageLink, "website">;

/** A name typed on its own, "@ironhouse" or "ironhouse": letters, digits, dots and underscores (and a YouTube handle's
 *  hyphens), with at least one letter or digit. One with a dot needs its "@", or it is read as an address ("iron.house"
 *  is a website's). Each service's own rules: an Instagram name neither starts nor ends with a dot, nor has two together;
 *  a TikTok name does not end with one. */
const HANDLE: Record<Service, RegExp> = {
  instagram: /^(?=.*[A-Za-z0-9])(?!\.)(?!.*\.\.)(?!.*\.$)[A-Za-z0-9._]{1,30}$/,
  tiktok: /^(?=.*[A-Za-z0-9])(?!.*\.$)[A-Za-z0-9._]{1,24}$/,
  youtube: /^(?=.*[A-Za-z0-9])[A-Za-z0-9._-]{3,30}$/,
  facebook: /^(?=.*[A-Za-z0-9])[A-Za-z0-9.]{1,80}$/,
};

/** Each service's own hosts. Nothing else is that service: "instagram.com.example.net", "l.instagram.com" (which bounces
 *  visitors on) and a look-alike written in other letters are not. */
const HOSTS: Record<Service, (host: string) => boolean> = {
  instagram: (host) => host === "instagram.com" || host === "www.instagram.com" || host === "m.instagram.com",
  // A Facebook page in a language of its own is at "en-gb.facebook.com".
  facebook: (host) =>
    ["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "mbasic.facebook.com", "fb.com", "www.fb.com"].includes(host) ||
    /^[a-z]{2}-[a-z]{2}\.facebook\.com$/.test(host),
  tiktok: (host) => ["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].includes(host),
  youtube: (host) => ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host),
};

/** First words of a service's addresses that are not somebody's page: its own screens, posts, and the addresses that
 *  bounce visitors on to another site. */
const NOT_A_PAGE: Record<"instagram" | "facebook" | "youtube", ReadonlySet<string>> = {
  instagram: new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "about", "legal", "developer", "web", "s", "challenge", "emails"]),
  facebook: new Set([
    "l", "login", "logout", "sharer", "dialog", "plugins", "help", "policies", "privacy", "terms", "watch", "reel", "reels",
    "photo", "photos", "events", "marketplace", "gaming", "settings", "home", "recover", "checkpoint", "hashtag", "search",
    "messages", "notifications", "friends", "bookmarks", "stories", "story", "flx", "ads", "business", "legal", "about",
    "media", "video", "videos", "live", "pages", "people", "groups", "share", "p", "profile", "permalink", "notes", "fundraisers",
  ]),
  youtube: new Set([
    "watch", "redirect", "results", "feed", "playlist", "shorts", "embed", "live", "channel", "c", "user", "attribution_link",
    "account", "premium", "music", "kids", "t", "about", "signin", "logout", "gaming", "hashtag", "post", "s", "yt", "v",
    "watch_videos", "supported_browsers", "upload", "create", "studio", "howyoutubeworks", "creators", "ads", "jobs", "new", "trends",
  ]),
};

const DIGITS = /^[0-9]{5,20}$/;
const CODE = /^[A-Za-z0-9]{5,20}$/;
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
/** A name in a Facebook page's address that carries its number ("Iron-House-Gym-100063…"), with at least one letter or
 *  digit. Letters of other languages are written as %-codes, and only those: a %-code of a plain sign ("%3F" for "?",
 *  "%2F" for "/") would hide another address in the name. */
const FB_NAME = /^(?=.{1,150}$)(?=.*[A-Za-z0-9])(?:[A-Za-z0-9._-]|%[89A-Fa-f][0-9A-Fa-f])+$/;
const YT_NAME = /^(?=.{1,100}$)(?=.*[A-Za-z0-9])(?:[A-Za-z0-9._-]|%[89A-Fa-f][0-9A-Fa-f])+$/;
/** A name read as its letters: one whose %-codes are broken, or stand for an unseen character, is no name. */
function plainName(name: string): boolean {
  try {
    return !hasUnseen(decodeURIComponent(name));
  } catch {
    return false;
  }
}
const fbName = (name: string): boolean => FB_NAME.test(name) && plainName(name);
const ytName = (name: string): boolean => YT_NAME.test(name) && plainName(name);

/** Hosts whose short links hide where they go. */
const SHORT_LINK_HOSTS: ReadonlySet<string> = new Set([
  "bit.ly", "bitly.com", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at",
  "tiny.cc", "rb.gy", "bit.do", "t.ly", "s.id", "v.gd", "shorte.st", "adf.ly", "tiny.one", "lnkd.in", "qrco.de", "short.io",
]);
/** Addresses that send a visitor on to another site: a link copied from a Facebook or Instagram post, a Google search
 *  result, a YouTube description, a Telegram preview. A host that is one, or a host and the first word of its path. */
const REDIRECT_HOSTS: ReadonlySet<string> = new Set(["l.facebook.com", "lm.facebook.com", "l.messenger.com", "l.instagram.com", "l.threads.net", "out.reddit.com"]);
const REDIRECT_PATHS: readonly { host: RegExp; first: ReadonlySet<string> }[] = [
  { host: /^((www|m)\.)?youtube\.com$/, first: new Set(["redirect", "attribution_link"]) },
  { host: /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/, first: new Set(["url", "amp", "aclk", "imgres"]) },
  { host: /^(www\.)?t\.me$/, first: new Set(["iv"]) },
  { host: /^(www\.)?tiktok\.com$/, first: new Set(["link"]) },
];
/** Whether an address sends a visitor on: a redirect's own host or path, or a path that carries another address. */
function isRedirect(url: URL): boolean {
  if (REDIRECT_HOSTS.has(url.hostname)) return true;
  const first = (partsOf(url)[0] ?? "").toLowerCase();
  if (REDIRECT_PATHS.some((r) => r.host.test(url.hostname) && r.first.has(first))) return true;
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // A broken %-code is left as it is.
  }
  return /https?:/i.test(path);
}

/** Endings that never name a public website. */
const PRIVATE_ENDINGS: ReadonlySet<string> = new Set(["localhost", "local", "internal", "test", "example", "invalid", "onion", "lan", "home", "corp", "intranet", "arpa"]);

/** Spaces, control characters, and the unseen ones that change how an address reads (zero-width marks, direction marks). */
function hasUnseen(text: string): boolean {
  // Each one is a single UTF-16 unit, so each unit is read on its own.
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (
      /\s/.test(text.charAt(at)) ||
      code < 0x20 ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x2028 && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0xfeff
    ) {
      return true;
    }
  }
  return false;
}

/** A typed address as a URL, https or http with nothing before the host and no port; null for anything else. */
function asUrl(text: string): URL | null {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text);
  let full: string;
  if (scheme !== null) {
    const name = (scheme[1] ?? "").toLowerCase();
    if (name !== "https" && name !== "http") return null;
    full = text;
  } else {
    full = text.startsWith("//") ? `https:${text}` : `https://${text}`;
  }
  let url: URL;
  try {
    url = new URL(full);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username !== "" || url.password !== "" || url.port !== "") return null;
  return url;
}

/** The path's parts, without empty ones. */
const partsOf = (url: URL): string[] => url.pathname.split("/").filter((part) => part !== "");

/** A service's page in its one kept form, from an address on its own host; null where the address is not a page. */
function servicePage(service: Service, url: URL): string | null {
  const parts = partsOf(url);
  const first = parts[0] ?? "";
  const second = parts[1] ?? "";
  const third = parts[2] ?? "";
  switch (service) {
    case "instagram":
      // "instagram.com/name", or a tab of it ("name/reels"): the profile.
      return HANDLE.instagram.test(first) && !NOT_A_PAGE.instagram.has(first.toLowerCase()) ? `https://www.instagram.com/${first}/` : null;
    case "facebook": {
      const lower = first.toLowerCase();
      if (lower === "profile.php") {
        const id = url.searchParams.get("id") ?? "";
        return DIGITS.test(id) ? `https://www.facebook.com/profile.php?id=${id}` : null;
      }
      // A link from Facebook's Share button: "share/1AbCdEfGh", or "share/p/…" for one post.
      if (lower === "share") {
        if (CODE.test(second) && parts.length === 2) return `https://www.facebook.com/share/${second}/`;
        if (/^[a-z]$/.test(second) && CODE.test(third) && parts.length === 3) return `https://www.facebook.com/share/${second}/${third}/`;
        return null;
      }
      if (lower === "p") return fbName(second) && parts.length === 2 ? `https://www.facebook.com/p/${second}/` : null;
      if (lower === "people" || lower === "pages") {
        return fbName(second) && DIGITS.test(third) && parts.length === 3 ? `https://www.facebook.com/${lower}/${second}/${third}/` : null;
      }
      if (lower === "groups") return fbName(second) && parts.length === 2 ? `https://www.facebook.com/groups/${second}/` : null;
      // "facebook.com/name", or a tab of it ("name/about"): the page.
      if (lower.endsWith(".php") || NOT_A_PAGE.facebook.has(lower) || !HANDLE.facebook.test(first)) return null;
      return `https://www.facebook.com/${first}`;
    }
    case "tiktok": {
      if (url.hostname === "vm.tiktok.com" || url.hostname === "vt.tiktok.com") {
        return CODE.test(first) && parts.length === 1 ? `https://${url.hostname}/${first}/` : null;
      }
      if (first === "t") return CODE.test(second) && parts.length === 2 ? `https://www.tiktok.com/t/${second}/` : null;
      // "tiktok.com/@name", or one of its videos: the profile.
      return first.startsWith("@") && HANDLE.tiktok.test(first.slice(1)) ? `https://www.tiktok.com/${first}` : null;
    }
    case "youtube": {
      if (url.hostname === "youtu.be") return VIDEO.test(first) && parts.length === 1 ? `https://youtu.be/${first}` : null;
      const lower = first.toLowerCase();
      if (first.startsWith("@")) return HANDLE.youtube.test(first.slice(1)) ? `https://www.youtube.com/${first}` : null;
      if (lower === "channel") return /^UC[A-Za-z0-9_-]{22}$/.test(second) ? `https://www.youtube.com/channel/${second}` : null;
      if (lower === "c" || lower === "user") return ytName(second) ? `https://www.youtube.com/${lower}/${second}` : null;
      if (lower === "watch") {
        const id = url.searchParams.get("v") ?? "";
        return VIDEO.test(id) && parts.length === 1 ? `https://www.youtube.com/watch?v=${id}` : null;
      }
      if (lower === "shorts") return VIDEO.test(second) && parts.length === 2 ? `https://www.youtube.com/shorts/${second}` : null;
      // An older channel's own name ("youtube.com/crunch").
      return ytName(first) && !NOT_A_PAGE.youtube.has(lower) ? `https://www.youtube.com/${first}` : null;
    }
  }
}

/** A host a website can be at: named, not a number, with a public ending. */
function isPublicHost(host: string): boolean {
  if (host.startsWith("[") || /^[0-9.]+$/.test(host)) return false;
  const labels = host.split(".");
  if (labels.length < 2) return false;
  if (!labels.every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return false;
  const ending = labels[labels.length - 1] ?? "";
  return /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(ending) && !PRIVATE_ENDINGS.has(ending);
}

function readWebsite(text: string): PageLinkReading {
  const url = asUrl(text);
  if (url === null || !isPublicHost(url.hostname)) return { ok: false, problem: "not_a_website" };
  if (SHORT_LINK_HOSTS.has(url.hostname.replace(/^www\./, ""))) return { ok: false, problem: "short_link" };
  if (isRedirect(url)) return { ok: false, problem: "redirect" };
  if (Object.values(HOSTS).some((isHost) => isHost(url.hostname))) return { ok: false, problem: "social_link" };
  // A page that takes money for whoever made the link is a payment detail, which never goes on a website (Q6).
  if (isPaymentAddress(url.hostname, url.pathname + url.search)) return { ok: false, problem: "payment_link" };
  // Built, never changed in place: https, and nothing after a "?" or a "#", so no address another site reads from the
  // query is carried. A name, a password or a port was refused already.
  const kept = `https://${url.hostname}${url.pathname}`;
  return kept.length > GYM_PAGE_LINK_MAX_CHARS ? { ok: false, problem: "not_a_website" } : { ok: true, url: kept };
}

/** A link as a business types it, read for its box. An empty box is no link. */
export function readPageLink(link: GymPageLink, typed: string): PageLinkReading {
  const text = typed.trim();
  if (text === "") return { ok: true, url: null };
  const refused: PageLinkReading = { ok: false, problem: link === "website" ? "not_a_website" : "not_this_service" };
  // Spaces or unseen characters inside an address: never one a person copied whole.
  if (text.length > GYM_PAGE_LINK_MAX_CHARS || hasUnseen(text)) return refused;
  if (link === "website") return readWebsite(text);
  // A name on its own: "@ironhouse", or one with no dot, no slash and no colon.
  const bare = text.startsWith("@") ? text.slice(1) : /^[^./:]+$/.test(text) ? text : null;
  if (bare !== null) {
    if (!HANDLE[link].test(bare)) return { ok: false, problem: "no_page" };
    const url = { instagram: `https://www.instagram.com/${bare}/`, facebook: `https://www.facebook.com/${bare}`, tiktok: `https://www.tiktok.com/@${bare}`, youtube: `https://www.youtube.com/@${bare}` }[link];
    // A name that is one of the service's own words ("@explore") is not a page.
    return readPageLink(link, url);
  }
  const url = asUrl(text);
  if (url === null || !HOSTS[link](url.hostname)) return refused;
  const page = servicePage(link, url);
  return page === null ? { ok: false, problem: "no_page" } : { ok: true, url: page };
}

/** A kept link as the public page draws it: only one this rule reads back unchanged, so a link kept before a rule was
 *  tightened is never drawn. */
export function shownPageLink(link: GymPageLink, kept: string | null): string | null {
  if (kept === null) return null;
  const read = readPageLink(link, kept);
  return read.ok && read.url === kept ? kept : null;
}

const ARTICLE: Record<Service, string> = { instagram: "an Instagram", facebook: "a Facebook", tiktok: "a TikTok", youtube: "a YouTube" };
const COPY_FROM: Record<Service, string> = {
  instagram: "On Instagram, open your profile, press Share profile, then Copy link, and paste it here.",
  facebook: "On Facebook, open your page, press Share, then Copy link, and paste it here.",
  tiktok: "On TikTok, open your profile, press Share, then Copy link, and paste it here.",
  youtube: "On YouTube, open your channel, press Share, then Copy link, and paste it here.",
};
const EXAMPLE: Record<Service, string> = {
  instagram: "instagram.com/yourname",
  facebook: "facebook.com/yourpage",
  tiktok: "tiktok.com/@yourname",
  youtube: "youtube.com/@yourname",
};

/** What the business reads under a box whose link is not kept. */
export function pageLinkWords(link: GymPageLink, problem: PageLinkProblem): string {
  if (link === "website") {
    if (problem === "short_link") return "Paste your website's full address, not a short link.";
    if (problem === "redirect") return "This link goes through another site first. Open your website and copy its address from the bar at the top.";
    if (problem === "social_link") return "This is a social media link. Paste it in its own box above, and your website's address here.";
    if (problem === "payment_link") return `This is a payment link. ${PAYMENT_DETAILS_WORDS.refused}`;
    return "Check your website's address. It should look like www.yourbusiness.com.";
  }
  return problem === "no_page"
    ? `Add the link to your own ${GYM_PAGE_LINK_WORDS[link]} page, such as ${EXAMPLE[link]}.`
    : `This isn't ${ARTICLE[link]} link. ${COPY_FROM[link]}`;
}

/** The links a page keeps, each its service's own address, or null. */
export const gymPageLinksSchema = z
  .object({
    instagram: z.string().max(GYM_PAGE_LINK_MAX_CHARS).nullable(),
    facebook: z.string().max(GYM_PAGE_LINK_MAX_CHARS).nullable(),
    tiktok: z.string().max(GYM_PAGE_LINK_MAX_CHARS).nullable(),
    youtube: z.string().max(GYM_PAGE_LINK_MAX_CHARS).nullable(),
    website: z.string().max(GYM_PAGE_LINK_MAX_CHARS).nullable(),
  })
  .strict();
export type GymPageLinks = z.infer<typeof gymPageLinksSchema>;
export const GYM_PAGE_NO_LINKS: GymPageLinks = { instagram: null, facebook: null, tiktok: null, youtube: null, website: null };

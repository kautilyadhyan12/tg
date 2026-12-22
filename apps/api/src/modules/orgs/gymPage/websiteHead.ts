// A BUSINESS'S WEBSITE, WRITTEN INTO ITS PAGE BEFORE IT IS SENT (ROADMAP Stage 2 item 29, Q6; spec Part 3 §16.11).
//
// The website is drawn in the browser, so a link pasted into WhatsApp, Instagram, Messages or Facebook would show no name
// or picture, and Google would read an empty page. So the server writes into the built page's head what those read: the
// business's name and town as its title, its headline or About us as its description, its top photo (its logo without one),
// its own address, and the details search engines read in their own form (schema.org's), each only as visitors see it on
// the page. A page that is off, taken down, or not there gets none of it, says it is not available and asks search engines
// to leave it out.
//
// The worst thing here: a business's typed words running as code on our website, or a detail it hid reaching a preview or
// Google. So everything comes from `publicPage`, which sends only what visitors see, and every word is escaped for where it
// goes: in an attribute or the title as HTML text, in the search engines' block and the page's data as JSON with nothing
// that can end it.
//
// The page's data goes inside it too (Q14-a), so a visitor makes one trip, not a second one for the name, the prices and
// Join: the very answer `/v1/public/gyms/{slug}` gives, in a block the browser never runs and the website reads.
import { WEBSITE_PAGE_DATA_ID, type OrgType, type PublicGymPage, type WebsiteDrawn, type WrittenWebsitePage } from "@app/shared";

/** Where the head's own lines go in the built page (`apps/web/gym.html`), and where the page's data does. */
const TITLE = /<title>[^<]*<\/title>/;
const MARK = "<!--website-head-->";
const DATA_MARK = "<!--website-page-->";

/** A description as search engines show one: about two lines. */
const DESCRIPTION_CHARS = 160;

/** Text as HTML text or an attribute's value: every character that could start markup or end the attribute is written as
 *  its entity. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"'`]/g, (ch) => `&#${String(ch.charCodeAt(0))};`);
}

/** JSON inside a <script> block: nothing in it can end the block or open a comment, whatever the business typed. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** One line, as a title or a description shows it: control and invisible characters and runs of spaces become one space. */
const oneLine = (text: string): string => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim();

/** Cut at a word, with "…", to at most `chars` characters. */
function cut(text: string, chars: number): string {
  if (text.length <= chars) return text;
  const at = text.lastIndexOf(" ", chars - 1);
  return `${text.slice(0, at > chars / 2 ? at : chars - 1).trimEnd()}…`;
}

/** schema.org's kind for each kind of business: a gym and a box are exercise gyms, a studio a place for a sport, and a
 *  trainer or a clinic a local business (never a medical one: KWAZO is a fitness app). */
const SCHEMA_TYPE: Record<OrgType, string> = {
  gym: "ExerciseGym",
  crossfit_box: "ExerciseGym",
  studio: "SportsActivityLocation",
  yoga_studio: "SportsActivityLocation",
  pilates_studio: "SportsActivityLocation",
  personal_trainer: "LocalBusiness",
  clinic: "LocalBusiness",
};

export interface WebsiteAddresses {
  /** The page's own address: \`https://kwazo.fyi/{slug}\`. */
  page: string;
  /** A photo's address on the websites' own address; \`small\` its small copy. */
  photo: (photoId: string, small: boolean) => string;
  logo: (logoId: string, small: boolean) => string;
}

/** The page's picture for a link's preview: the top photo's small copy (the photo where it has none), else the logo's. */
function previewPicture(page: PublicGymPage, at: WebsiteAddresses): { url: string; width: number | null; height: number | null } | null {
  const main = page.photos.find((photo) => photo.place === "main");
  if (main !== undefined) {
    const size = main.small ?? { width: main.width, height: main.height };
    return { url: at.photo(main.id, main.small !== null), width: size.width, height: size.height };
  }
  if (page.logo !== null) return { url: at.logo(page.logo.id, page.logo.small), width: null, height: null };
  return null;
}

/** The lines for a page visitors see. */
function liveLines(page: PublicGymPage, at: WebsiteAddresses, embed: boolean): string[] {
  const name = oneLine(page.name);
  const city = page.city === null ? "" : oneLine(page.city);
  const title = city === "" ? name : `${name} · ${city}`;
  const said = [page.headline, page.about].map(oneLine).filter((text) => text !== "");
  const description = cut(said.length > 0 ? said.join(" · ") : `${name}${city === "" ? "" : `, ${city}`}: opening hours and how to get in touch.`, DESCRIPTION_CHARS);
  const picture = previewPicture(page, at);
  const meta = (key: string, value: string, attr = "property"): string => `<meta ${attr}="${key}" content="${escapeHtml(value)}">`;
  const lines = [
    `<link rel="canonical" href="${escapeHtml(at.page)}">`,
    meta("description", description, "name"),
    meta("og:type", "website"),
    meta("og:site_name", name),
    meta("og:title", title),
    meta("og:description", description),
    meta("og:url", at.page),
    meta("twitter:card", picture === null || page.photos.every((photo) => photo.place !== "main") ? "summary" : "summary_large_image", "name"),
  ];
  // The form alone, framed in the business's own website, is not a page of its own for a search engine.
  if (embed) lines.push(`<meta name="robots" content="noindex">`);
  if (picture !== null) {
    lines.push(meta("og:image", picture.url), meta("og:image:alt", name));
    if (picture.width !== null && picture.height !== null) lines.push(meta("og:image:width", String(picture.width)), meta("og:image:height", String(picture.height)));
  }
  lines.push(`<script type="application/ld+json">${scriptJson(searchDetails(page, at, description, picture?.url ?? null))}</script>`);
  return [`<title>${escapeHtml(title)}</title>`, ...lines];
}

/** The details search engines read (schema.org): only what the page shows visitors, as \`publicPage\` sent it. */
function searchDetails(page: PublicGymPage, at: WebsiteAddresses, description: string, image: string | null): Record<string, unknown> {
  const details: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": SCHEMA_TYPE[page.orgType],
    name: oneLine(page.name),
    url: at.page,
    description,
  };
  if (image !== null) details.image = image;
  if (page.logo !== null) details.logo = at.logo(page.logo.id, page.logo.small);
  if (page.reach.address !== null) {
    details.address = { "@type": "PostalAddress", streetAddress: oneLine(page.reach.address), ...(page.city === null ? {} : { addressLocality: oneLine(page.city) }) };
  } else if (page.city !== null) {
    details.address = { "@type": "PostalAddress", addressLocality: oneLine(page.city) };
  }
  if (page.reach.phone !== null) details.telephone = oneLine(page.reach.phone);
  if (page.reach.email !== null) details.email = oneLine(page.reach.email);
  const sameAs = Object.values(page.links).filter((link): link is string => link !== null);
  if (sameAs.length > 0) details.sameAs = sameAs;
  return details;
}

/** The lines for a page nobody sees: not available, and left out by search engines. */
const goneLines = (): string[] => [`<title>Page not available</title>`, `<meta name="robots" content="noindex">`];

/** The built page with the website's head written in. \`page\` null: off, taken down or not there. A built page without the
 *  places to write into is sent as it is. */
export function websiteHtml(template: string, page: PublicGymPage | null, at: WebsiteAddresses, embed = false): string {
  if (!TITLE.test(template) || !template.includes(MARK)) return template;
  const [title, ...rest] = page === null ? goneLines() : liveLines(page, at, embed);
  // Cut and joined, never \`replace\` with a string: a "$" in a business's words is only a "$".
  const withTitle = splice(template, TITLE, title ?? "");
  const at2 = withTitle.indexOf(MARK);
  return `${withTitle.slice(0, at2)}${rest.join("\n    ")}${withTitle.slice(at2 + MARK.length)}`;
}

/** The page with its data written into its body for the website to read, as `slug`'s; `page` null: nobody sees it; `drawn`:
 *  how the page was drawn, null when it was not (`websiteDrawing.ts`). A built page with no place for it is sent without, and the website asks for the data as it did before Q14-a. No word a business
 *  typed can be the place: every "<" of theirs is escaped by now. */
export function websitePageData(html: string, slug: string, page: PublicGymPage | null, drawn: WebsiteDrawn | null = null): string {
  const at = html.indexOf(DATA_MARK);
  if (at < 0) return html;
  const written: WrittenWebsitePage = { slug, page, ...(drawn === null ? {} : { drawn }) };
  return `${html.slice(0, at)}<script type="application/json" id="${WEBSITE_PAGE_DATA_ID}">${scriptJson(written)}</script>${html.slice(at + DATA_MARK.length)}`;
}

function splice(text: string, pattern: RegExp, put: string): string {
  const found = pattern.exec(text);
  if (found === null) return text;
  return `${text.slice(0, found.index)}${put}${text.slice(found.index + found[0].length)}`;
}

/** Google's list of the websites' pages. Each address is one of ours, escaped all the same. */
export function websiteSitemap(origin: string, pages: readonly { slug: string; updatedAt: Date }[]): string {
  const urls = pages.map(
    (page) => `  <url>\n    <loc>${escapeHtml(`${origin}/${page.slug}`)}</loc>\n    <lastmod>${page.updatedAt.toISOString().slice(0, 10)}</lastmod>\n  </url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}${urls.length > 0 ? "\n" : ""}</urlset>\n`;
}

/** The websites' own robots.txt: everything may be read, and the list of pages is named. */
export const websiteRobots = (origin: string): string => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;

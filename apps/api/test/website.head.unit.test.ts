// A business's website's head, written by the server (Q6). The worst thing: a business's typed words running as code on our
// website. The words below are real attacks, from OWASP's XSS Filter Evasion Cheat Sheet and its prevention cheat sheet
// (cheatsheetseries.owasp.org), and the signs JavaScript's own `replace` reads in a replacement ("$&", "$'"), never the
// code's own list.
import { describe, expect, it } from "vitest";
import { WEBSITE_PAGE_DATA_ID, publicGymPageSchema, writtenWebsitePageSchema, type PublicGymPage } from "@app/shared";
import { escapeHtml, scriptJson, websiteHtml, websitePageData, websiteRobots, websiteSitemap, type WebsiteAddresses } from "../src/modules/orgs/gymPage/websiteHead.js";

const TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Business website</title>
    <!--website-head-->
  </head>
  <body><div id="root"></div><!--website-page--><script type="module" src="/assets/gym-abc.js"></script></body>
</html>`;

const AT: WebsiteAddresses = {
  page: "https://pages.example.test/iron-house",
  photo: (id, small) => `https://pages.example.test/v1/public/gyms/iron-house/photos/${id}${small ? "/small" : ""}`,
  logo: (id, small) => `https://pages.example.test/v1/public/gyms/iron-house/logo/${id}${small ? "/small" : ""}`,
};

const MAIN = "6f1c1c8e-6f0a-4f3a-9a52-2a4a6d8f0001";
const LOGO = "6f1c1c8e-6f0a-4f3a-9a52-2a4a6d8f0002";

function page(over: Partial<PublicGymPage> = {}): PublicGymPage {
  return publicGymPageSchema.parse({
    name: "Iron House",
    city: "Guwahati",
    orgType: "gym",
    headline: "Strength for everyone",
    about: "Open early, closed late.",
    facilities: [],
    ownFacilities: [],
    photos: [],
    logo: null,
    hours: { mode: "open_24h", timezone: "Asia/Kolkata", week: [], closures: [] },
    robotCheckKey: "k",
    ...over,
  });
}

/** What the browser would run: every <script> element's text, the template's own module script excluded. */
const scripts = (html: string): string[] => [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !(m[1] ?? "").includes("src=")).map((m) => `${m[1] ?? ""}|${m[2] ?? ""}`);

const ATTACKS = [
  `<script>alert(1)</script>`,
  `"><script>alert(document.cookie)</script>`,
  `'><img src=x onerror=alert(1)>`,
  `</script><script>alert(1)</script>`,
  `</title><script>alert(1)</script>`,
  `<!--website-head--><script>alert(1)</script>`,
  `<!--website-page--><script>alert(1)</script>`,
  `<!--<script>`,
  `--></script><script>alert(1)</script>`,
  `<svg/onload=alert(1)>`,
  `javascript:alert(1)`,
  `" onmouseover="alert(1)`,
  `\u2028</script>\u2029<script>alert(1)//`,
  `$& $' $\` $1 $$`,
];

describe("a business's website's head", () => {
  it.each(ATTACKS)("the worst thing: typed words are only ever text, wherever they go: %s", (attack) => {
    const html = websiteHtml(TEMPLATE, page({ name: `Iron ${attack}`, city: attack, headline: attack, about: attack, reach: { address: attack, phone: attack, whatsapp: null, email: attack } }), AT);
    // No element the business made: the only <script> elements are the template's own and the search engines' block.
    const blocks = scripts(html);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.startsWith(` type="application/ld+json"|`)).toBe(true);
    expect(html).not.toMatch(/<(img|svg)\b/i);
    // Every line written into the head is one of the four kinds, and no attribute's value holds a quote or a bracket.
    const head = html.slice(html.indexOf("<title>"), html.indexOf("</head>")).trim().split(/\n\s*/);
    for (const line of head) {
      expect(line).toMatch(/^(<title>[^<>]*<\/title>|<link rel="canonical" href="[^"<>]*">|<meta (name|property)="[^"<>]*" content="[^"<>]*">|<script type="application\/ld\+json">[^<>]*<\/script>)$/);
    }
    // The search engines' block reads back as the words typed, whole, and cannot end itself early.
    const json = (blocks[0] ?? "").split("|").slice(1).join("|");
    expect(json).not.toMatch(/<\/?script/i);
    const details = JSON.parse(json) as { name: string; telephone: string };
    expect(details.name).toBe(`Iron ${attack}`.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim());
    expect(details.telephone).toBe(attack.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim());
    // The template's own script is still there, once, and nothing else of the page moved.
    expect(html.match(/<script type="module" src="\/assets\/gym-abc.js"><\/script>/g)).toHaveLength(1);
    expect(html).not.toContain("<!--website-head-->");
  });

  // Q14-a: the page's own data goes inside the page too, so every box a business types in is now written into it.
  it.each(ATTACKS)("the worst thing: the page's data is one block of text nothing typed can end, and reads back as typed: %s", (attack) => {
    const title = attack.slice(0, 40); // a title's box takes no more
    const typed = page({
      name: `Iron ${attack}`,
      city: attack,
      headline: attack,
      about: attack,
      ownFacilities: [attack],
      reach: { address: attack, phone: attack, whatsapp: null, email: attack },
      highlights: [{ title, line: attack }],
      questions: [{ question: attack, answer: attack }],
      offer: { title, line: attack, ends: "2027-01-31" },
      sections: [{ id: MAIN, title, words: attack }],
      coaches: [{ id: LOGO, name: attack, role: attack, words: attack }],
    });
    const html = websitePageData(websiteHtml(TEMPLATE, typed, AT), "iron-house", typed);
    // The search engines' block and the page's data, and nothing a business made.
    const blocks = scripts(html);
    expect(blocks.map((block) => block.split("|")[0])).toEqual([` type="application/ld+json"`, ` type="application/json" id="${WEBSITE_PAGE_DATA_ID}"`]);
    const json = (blocks[1] ?? "").split("|").slice(1).join("|");
    // Not one sign that could end the block, open a comment or start an element.
    expect(json).not.toMatch(/[<>&\u2028\u2029]/);
    expect(writtenWebsitePageSchema.parse(JSON.parse(json))).toEqual({ slug: "iron-house", page: typed });
    // It is in the body, after the place the page is drawn in; the built page's own script is still there, once.
    expect(html.indexOf(`id="${WEBSITE_PAGE_DATA_ID}"`)).toBeGreaterThan(html.indexOf(`<div id="root">`));
    expect(html.match(/<script type="module" src="\/assets\/gym-abc.js"><\/script>/g)).toHaveLength(1);
    expect(html).not.toContain("<!--website-page-->");
    expect(html).not.toMatch(/<(img|svg)\b/i);
  });

  it("a page nobody sees carries only that it is not there; a built page with no place for the data is sent without it", () => {
    const gone = websitePageData(websiteHtml(TEMPLATE, null, AT), "iron-house", null);
    expect(scripts(gone)).toEqual([` type="application/json" id="${WEBSITE_PAGE_DATA_ID}"|{"slug":"iron-house","page":null}`]);
    const older = TEMPLATE.replace("<!--website-page-->", "");
    expect(websitePageData(older, "iron-house", page())).toBe(older);
  });

  it("escapes every sign that can start markup or end an attribute", () => {
    expect(escapeHtml(`<a href="x" title='y'>&\``)).toBe("&#60;a href=&#34;x&#34; title=&#39;y&#39;&#62;&#38;&#96;");
    expect(scriptJson({ a: "</script><!--\u2028\u2029&" })).toBe('{"a":"\\u003c/script\\u003e\\u003c!--\\u2028\\u2029\\u0026"}');
  });

  it("a page nobody sees says it is not available and asks search engines to leave it out, with nothing of the business", () => {
    const html = websiteHtml(TEMPLATE, null, AT);
    expect(html).toContain("<title>Page not available</title>");
    expect(html).toContain(`<meta name="robots" content="noindex">`);
    expect(html).not.toContain("og:");
    expect(html).not.toContain("ld+json");
  });

  it("a link's preview shows the top photo's small copy, else the photo, else the logo's small copy; its size where known", () => {
    const small = websiteHtml(TEMPLATE, page({ photos: [{ id: MAIN, width: 2000, height: 1500, place: "main", small: { width: 1200, height: 900 } }] }), AT);
    expect(small).toContain(`<meta property="og:image" content="${AT.photo(MAIN, true)}">`);
    expect(small).toContain(`<meta property="og:image:width" content="1200">`);
    expect(small).toContain(`<meta name="twitter:card" content="summary_large_image">`);
    const whole = websiteHtml(TEMPLATE, page({ photos: [{ id: MAIN, width: 2000, height: 1500, place: "main", small: null }] }), AT);
    expect(whole).toContain(`<meta property="og:image" content="${AT.photo(MAIN, false)}">`);
    expect(whole).toContain(`<meta property="og:image:width" content="2000">`);
    const logo = websiteHtml(TEMPLATE, page({ logo: { id: LOGO, small: true } }), AT);
    expect(logo).toContain(`<meta property="og:image" content="${AT.logo(LOGO, true)}">`);
    expect(logo).toContain(`<meta name="twitter:card" content="summary">`);
    const none = websiteHtml(TEMPLATE, page(), AT);
    expect(none).not.toContain("og:image");
  });

  it("names the page with its town, and describes it with its headline and About us, cut at a word", () => {
    const html = websiteHtml(TEMPLATE, page({ about: "word ".repeat(80) }), AT);
    expect(html).toContain("<title>Iron House · Guwahati</title>");
    const description = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? "";
    expect(description.startsWith("Strength for everyone · word word")).toBe(true);
    expect(description.endsWith("…")).toBe(true);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(html).toContain(`<link rel="canonical" href="${AT.page}">`);
  });

  it("the form alone, framed in the business's own website, is left out by search engines", () => {
    expect(websiteHtml(TEMPLATE, page(), AT, true)).toContain(`<meta name="robots" content="noindex">`);
    expect(websiteHtml(TEMPLATE, page(), AT, false)).not.toContain("noindex");
  });

  it("a built page without the places to write into is sent as it was built", () => {
    const plain = "<html><head><title>x</title></head></html>";
    expect(websiteHtml(plain, page(), AT)).toBe(plain);
  });

  it("Google's list names each page once, with its day, and robots.txt names the list", () => {
    const xml = websiteSitemap("https://pages.example.test", [
      { slug: "iron-house", updatedAt: new Date("2026-12-12T10:00:00Z") },
      { slug: "zen-yoga", updatedAt: new Date("2026-11-30T23:59:59Z") },
    ]);
    expect(xml).toContain("<loc>https://pages.example.test/iron-house</loc>\n    <lastmod>2026-12-12</lastmod>");
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(websiteSitemap("https://pages.example.test", [])).toContain("<urlset");
    expect(websiteRobots("https://pages.example.test")).toBe("User-agent: *\nAllow: /\n\nSitemap: https://pages.example.test/sitemap.xml\n");
  });
});

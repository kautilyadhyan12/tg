// A business's website drawn by the server before it is sent (Q14-a), beside what draws it (`apps/web/src/websiteDraw.test.jsx`):
// a website is never stopped by its drawing, a failure tells the log nothing a business typed, and the visitor's language is
// read from what browsers really send.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import type { WrittenWebsitePage } from "@app/shared";
import { drawnWebsite, readDrawing, visitorLocale, withDrawing } from "../src/modules/orgs/gymPage/websiteDrawing.js";

const folder = mkdtempSync(join(tmpdir(), "q14a-drawing-"));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});
const PAGE_FILE = join(folder, "gym.html");
const naming = (file: string) => `<body><div id="root"><!--website-drawn:${file}--></div></body>`;
const made = (file: string, code: string): string => {
  writeFileSync(join(folder, file), code);
  return naming(file);
};
const WRITTEN: WrittenWebsitePage = { slug: "iron-house", page: null, drawn: { at: "2026-12-22T10:00:00.000Z", locale: "en", embedded: false } };
const logged = () => {
  const said: string[] = [];
  return { said, log: { error: (obj: object, msg: string) => void said.push(`${JSON.stringify(obj)} ${msg}`) } };
};

describe("a website drawn by the server", () => {
  it("is drawn by the file its own page names, given what the page carries", async () => {
    const { said, log } = logged();
    const template = made("website-draw-good.mjs", "export const drawWebsite = (given) => `<p>${given.slug} ${given.drawn.locale}</p>`;");
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBe("<p>iron-house en</p>");
    expect(said).toEqual([]);
  });

  it("two builds at once: each page is drawn by its own build's file, never the other's", async () => {
    const { log } = logged();
    const older = made("website-draw-0ld.mjs", "export const drawWebsite = () => '<p>old</p>';");
    const newer = made("website-draw-new.mjs", "export const drawWebsite = () => '<p>new</p>';");
    const drawn = [];
    for (const template of [older, newer, older]) drawn.push(await drawnWebsite(template, PAGE_FILE, WRITTEN, log));
    expect(drawn).toEqual(["<p>old</p>", "<p>new</p>", "<p>old</p>"]);
  });

  it.each([
    ["a page of a build before this", "<body><div id=\"root\"></div></body>"],
    ["a page as Vite's own server has it", "<body><div id=\"root\"><!--website-drawn--></div></body>"],
    ["a name that leaves the folder", naming("website-draw-x/../../../etc/passwd.mjs")],
    ["another file of the site", naming("index.mjs")],
  ])("is sent undrawn, with nothing said, by %s", async (_why, template) => {
    const { said, log } = logged();
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBeNull();
    expect(said).toEqual([]);
  });

  it("is sent undrawn when the file is not there or draws nothing, said once; and drawn as soon as the file is there", async () => {
    const { said, log } = logged();
    const template = naming("website-draw-late.mjs");
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBeNull();
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBeNull();
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("website-draw-late.mjs");
    made("website-draw-late.mjs", "export const drawWebsite = () => '<p>here now</p>';");
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBe("<p>here now</p>");
    expect(said).toHaveLength(1);
    const other = logged();
    expect(await drawnWebsite(made("website-draw-0ther.mjs", "export const somethingElse = 1;"), PAGE_FILE, WRITTEN, other.log)).toBeNull();
    expect(await drawnWebsite(made("website-draw-empty.mjs", "export const drawWebsite = () => '';"), PAGE_FILE, WRITTEN, other.log)).toBeNull();
    expect(other.said).toHaveLength(2);
  });

  // Run as the server is run (`infra/Dockerfile`: node with tsx), whose own reading of files is what this is about: this test's
  // reads a file again by itself, and Node does not.
  it("a file read while it was still being copied is read again once it is whole, and one that stays broken runs once however many visit", () => {
    const whole = "globalThis.reads = (globalThis.reads ?? 0) + 1; export const drawWebsite = () => '<p>whole</p>';";
    const script = join(folder, "as-the-server.mts");
    writeFileSync(
      script,
      `import { writeFileSync } from "node:fs";
       import { drawnWebsite } from ${JSON.stringify(new URL("../src/modules/orgs/gymPage/websiteDrawing.ts", import.meta.url).href)};
       const folder = ${JSON.stringify(folder)}; const whole = ${JSON.stringify(whole)}; let said = 0; const log = { error: () => { said += 1; } };
       const draw = (file) => drawnWebsite("<!--website-drawn:" + file + "-->", folder + "/gym.html", { slug: "x", page: null }, log);
       const out = {};
       for (const [name, part] of [["half", whole.slice(0, 70)], ["empty", ""]]) {
         const file = "website-draw-" + name + ".mjs"; writeFileSync(folder + "/" + file, part);
         const first = [await draw(file), await draw(file)]; writeFileSync(folder + "/" + file, whole); out[name] = [...first, await draw(file)];
       }
       writeFileSync(folder + "/website-draw-stays.mjs", "globalThis.broken = (globalThis.broken ?? 0) + 1; throw new Error('broken')");
       for (let i = 0; i < 5; i++) await draw("website-draw-stays.mjs");
       console.log(JSON.stringify({ ...out, broken: globalThis.broken, said }));`,
    );
    const answer: unknown = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", script], { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8" }));
    expect(answer).toEqual({ half: [null, null, "<p>whole</p>"], empty: [null, null, "<p>whole</p>"], broken: 1, said: 3 });
  }, 60_000);

  it("read as the server starts, a drawing is ready for the first visitor; one that is not there stops nothing", async () => {
    const { said, log } = logged();
    const template = made("website-draw-ready.mjs", "globalThis.q14aRead = (globalThis.q14aRead ?? 0) + 1; export const drawWebsite = () => `<p>${globalThis.q14aRead}</p>`;");
    await readDrawing(template, PAGE_FILE, log);
    expect(Reflect.get(globalThis, "q14aRead")).toBe(1);
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBe("<p>1</p>");
    await readDrawing(naming("website-draw-never.mjs"), PAGE_FILE, log);
    expect(said).toHaveLength(1);
  });

  it("a drawing that fails tells the log which website, and none of the words a business typed", async () => {
    const { said, log } = logged();
    const template = made("website-draw-fails.mjs", "export const drawWebsite = () => { throw new TypeError('call Asha on +91 98765 43210'); };");
    expect(await drawnWebsite(template, PAGE_FILE, WRITTEN, log)).toBeNull();
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("iron-house");
    expect(said[0]).toContain("TypeError");
    expect(said[0]).not.toContain("Asha");
  });

  it("is put in its place as it was drawn, a \"$\" only a \"$\", and nothing else of the page moves", () => {
    expect(withDrawing(`a${naming("website-draw-x1.mjs")}b`, "<p>$& $' $` $1 $$</p>")).toBe(`a<body><div id="root"><p>$& $' $\` $1 $$</p></div></body>b`);
    expect(withDrawing("<div id=\"root\"></div>", "<p>x</p>")).toBe("<div id=\"root\"></div>");
  });
});

// The headers browsers send (MDN, "Accept-Language"; Chrome's, Safari's and Firefox's defaults), a link's preview reader, which
// sends none, and what no browser sends.
describe("the visitor's language", () => {
  it.each([
    ["en-US,en;q=0.9", "en-US"],
    ["en-GB,en-US;q=0.9,en;q=0.8", "en-GB"],
    ["en-IN,en-GB;q=0.9,en-US;q=0.8,en;q=0.7,hi;q=0.6", "en-IN"],
    ["fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5", "fr-CH"],
    ["de", "de"],
    ["zh-Hant-TW,zh;q=0.9", "zh-Hant-TW"],
    ["en;q=0.5, pt-BR", "pt-BR"],
    ["*", "en"],
    ["de;q=0, fr", "fr"],
    [undefined, "en"],
    ["", "en"],
    ["qq-QQ", "en"],
    ["en_US", "en"],
    [`"><script>alert(1)</script>`, "en"],
    ["../../etc", "en"],
    [`${"x".repeat(5000)},de`, "en"],
  ])("%s", (header, locale) => {
    expect(visitorLocale(header)).toBe(locale);
  });
});

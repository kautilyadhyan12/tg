// A BUSINESS'S WEBSITE, DRAWN BY THE SERVER BEFORE IT IS SENT (ROADMAP Stage 2 item 29, Q14-a; spec Part 3 §16.11): a visitor
// reads the name, the prices and Join as soon as the page has come, on slow data seconds before the code that used to draw
// them. It is drawn by the website's own component, which its build makes one file of beside the built page
// (`apps/web/websiteBuild.js`), so there is one drawing and never two that could show a different price.
//
// Nothing here can stop a website: with no drawing file, or one that fails, the page goes out as it did before, its data
// inside it, and the visitor's browser draws it.
import { stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { WrittenWebsitePage } from "@app/shared";

/** The place for the drawing in the built page, with the name of the file that makes it. */
const PLACE = /<!--website-drawn:(website-draw-[0-9a-z]{1,64}\.mjs)-->/;

type Draw = (written: WrittenWebsitePage) => unknown;
interface Drawing {
  drawWebsite: Draw;
}
const isDrawing = (made: unknown): made is Drawing => typeof made === "object" && made !== null && "drawWebsite" in made && typeof made.drawWebsite === "function";

interface Log {
  error: (obj: object, msg: string) => void;
}

/** What draws the built page in `template`, read from its own folder once; null when it names none, or it cannot be read. */
const read = new Map<string, Draw>();
/** The files that could not be read, each said once, with its size and time when it was last tried ("" when it was not there):
 *  it is tried again only once it has changed, as one still being copied has, so a broken one costs a visit nothing. */
const unread = new Map<string, string>();
async function drawingOf(template: string, pageFile: string, log: Log): Promise<Draw | null> {
  const name = PLACE.exec(template)?.[1];
  if (name === undefined) return null;
  const file = join(dirname(pageFile), name);
  const known = read.get(file);
  if (known !== undefined) return known;
  let tried = "";
  try {
    const { size, mtimeMs } = await stat(file);
    tried = `${String(size)}-${String(mtimeMs)}`;
    if (unread.get(file) === tried) return null;
    // Under an address of its own each time it has changed: Node keeps what it first read under an address, a failure too.
    const made: unknown = await import(`${pathToFileURL(file).href}?read=${tried}`);
    if (!isDrawing(made)) throw new Error("it exports no drawWebsite");
    read.set(file, made.drawWebsite);
    return made.drawWebsite;
  } catch (err) {
    if (!unread.has(file)) log.error({ err, file: name }, "websites are sent undrawn: the file that draws them could not be read");
    unread.set(file, tried);
    return null;
  }
}

/** Reads the file that draws the built page as the server starts, so no visitor waits for it (half a second, 2026-12-22). */
export async function readDrawing(template: string, pageFile: string, log: Log): Promise<void> {
  await drawingOf(template, pageFile, log);
}

/** The website as HTML, or null when it cannot be drawn. */
export async function drawnWebsite(template: string, pageFile: string, written: WrittenWebsitePage, log: Log): Promise<string | null> {
  const draw = await drawingOf(template, pageFile, log);
  if (draw === null) return null;
  try {
    const html = draw(written);
    if (typeof html !== "string" || html === "") throw new Error("it drew nothing");
    return html;
  } catch (err) {
    // The name alone: the words a business typed stay out of the logs.
    log.error({ reason: err instanceof Error ? err.name : "unknown", slug: written.slug }, "a website is sent undrawn: its drawing failed");
    return null;
  }
}

/** The page with its drawing in the place the build keeps for it. No word a business typed can be the place: every "<" of
 *  theirs is escaped by now. Cut and joined, never `replace`d, so a "$" of theirs is only a "$". */
export function withDrawing(html: string, drawing: string): string {
  const place = PLACE.exec(html);
  if (place === null) return html;
  return `${html.slice(0, place.index)}${drawing}${html.slice(place.index + place[0].length)}`;
}

/** The language days are written in until the visitor's own browser writes them: the first one it asks for that we can
 *  write, else English. */
export function visitorLocale(header: string | undefined): string {
  const asked = (header ?? "")
    .slice(0, 500)
    .split(",")
    .map((one) => {
      const [tag = "", ...rest] = one.trim().split(";");
      const q = /^\s*q=([01](?:\.\d{1,3})?)\s*$/.exec(rest.join(";"))?.[1];
      return { tag: tag.trim(), q: q === undefined ? 1 : Number(q) };
    })
    .filter(({ tag, q }) => /^[a-z]{2,3}(-[a-z0-9]{1,8}){0,3}$/i.test(tag) && q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of asked) {
    try {
      const [known] = Intl.DateTimeFormat.supportedLocalesOf([tag]);
      if (known !== undefined) return known;
    } catch {
      // Not a language's name: the next one.
    }
  }
  return "en";
}

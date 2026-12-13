// The body readings kept on the laptop's disk (ROADMAP 54v; spec Part 2 §12.5). Reading a video's body (bodyReading.ts)
// is about 97 in 100 of a proof's time, and the same video, or the same replay of it, is read again by every proof file,
// every measuring command and every run. So on the laptop each reading is kept, packed, under
// packages/movement/node_modules/.cache/readings, and used again while BOTH of these are what they were:
//   - the pictures read, every number of them: the key is the SHA-256 of the pictures themselves, so another video, a
//     video measured again, another replay, another seed or a passer-by placed at other reps is another key;
//   - the body-reading code: every file bodyReading.ts loads, found by following its imports (into another package of
//     this repository only to the file that defines each name it takes, so a change elsewhere in @app/shared does not
//     count), this file, Node's version and the format's number. Any change to one of them and no kept reading is used.
// GitHub keeps nothing: with CI set, every run reads every body afresh. MOVEMENT_KEEP=off does the same on the laptop;
// deleting the folder empties it. Only the latest code's readings are kept, at most KEPT_MOST bytes.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import v8 from "node:v8";
import { gunzipSync, gzipSync } from "node:zlib";
import ts from "typescript";
import type { MovementFrame } from "@app/shared/movement";
import type { MeasuredBody } from "../src/body/measures.js";
import type { CheckedBody } from "../src/body/possible.js";
import type { SteadyBody } from "../src/body/steady.js";
import { readBody, runChecks, type Run } from "./bodyReading.js";

/** The number of the kept file's format: raised when what is kept changes shape. */
export const KEPT_FORMAT = 1;
/** Where the readings are kept: inside node_modules, which git ignores, beside the typecheck's and lint's kept runs. */
export const KEPT_DIR = join(import.meta.dirname, "../node_modules/.cache/readings");
/** The most the kept readings may take, bytes; past it the oldest are deleted down to three quarters of it. */
export const KEPT_MOST = 4e9;
/** The file the body reading is, whose imports are followed for the key. */
export const READING_FILE = join(import.meta.dirname, "bodyReading.ts");
const THIS_FILE = join(import.meta.dirname, "keptReadings.ts");
const REPO = resolve(import.meta.dirname, "../../..");
/** An import of this repository's own by a package's name: every "@app/..." but the movement's own data files, which
 *  lie in this package and hold no code. A data file of another package has no door here, so it stops the follower. */
const OWN_CODE = /^@app\/(?!movement\/.+\.json$)/;

/** Whether readings are kept: on the laptop, unless MOVEMENT_KEEP is "off"; never on GitHub (CI set). */
export function keepingOn(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return (env.CI ?? "") === "" && env.MOVEMENT_KEEP !== "off";
}

// ── The key of the pictures ─────────────────────────────────────────────────────────────
/** The SHA-256 of every number and every field of the pictures, in order (`contentKey`). */
export function framesKey(frames: readonly MovementFrame[]): string {
  return contentKey(frames);
}

/** The SHA-256 of a value written one fixed way: every number as its 8 bytes (every NaN as one), every string, true,
 *  false, null and undefined by a sign of its own, and every array and object with its length and, for an object, each
 *  field's name before its value, in order. Node's own serializer (v8.serialize) is not used for it: it writes the same
 *  number one way or another as the engine happens to hold it, which can change while a video is read (54v: the same
 *  pictures got two keys). A Map, a typed array or anything else is refused: it cannot be named. */
export function contentKey(value: unknown): string {
  const hash = createHash("sha256");
  const buffer = new Float64Array(16_384);
  let at = 0;
  const flush = (): void => {
    hash.update(new Uint8Array(buffer.buffer, 0, at * 8));
    at = 0;
  };
  const put = (x: number): void => {
    if (at === buffer.length) flush();
    buffer[at++] = Number.isNaN(x) ? Number.NaN : x;
  };
  const text = (x: string): void => {
    put(x.length);
    for (let i = 0; i < x.length; i++) put(x.charCodeAt(i));
  };
  const walk = (x: unknown): void => {
    if (typeof x === "number") {
      put(1);
      put(x);
    } else if (typeof x === "string") {
      put(2);
      text(x);
    } else if (x === true) put(3);
    else if (x === false) put(4);
    else if (x === null) put(5);
    else if (x === undefined) put(6);
    else if (Array.isArray(x)) {
      put(7);
      put(x.length);
      for (let i = 0; i < x.length; i++) {
        if (i in x) walk(x[i]);
        else put(8);
      }
    } else if (typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype) {
      const keys = Object.keys(x);
      // Only plain fields: one hidden from Object.keys or worked out by a getter would be left out of the key.
      if (Object.getOwnPropertyNames(x).length !== keys.length || Object.getOwnPropertySymbols(x).length > 0) throw new Error("keptReadings: a field of the pictures is hidden");
      put(9);
      put(keys.length);
      for (const k of keys) {
        const field = Object.getOwnPropertyDescriptor(x, k);
        if (field === undefined || !("value" in field)) throw new Error(`keptReadings: the pictures' field ${k} is worked out, not held`);
        text(k);
        walk(field.value);
      }
    } else throw new Error(`keptReadings: a ${Object.prototype.toString.call(x)} in the pictures cannot be named`);
  };
  walk(value);
  flush();
  return hash.digest("hex");
}

// ── The key of the code ─────────────────────────────────────────────────────────────────
/** One import of a file: where from, and the names it takes, by their name in the module they come from ("all": the
 *  whole module). */
interface Taken {
  readonly from: string;
  readonly names: readonly string[] | "all";
}

/** A file as TypeScript's own parser reads it: every way of writing an import is read the way the code itself is. */
const parsed = (file: string, text: string): ts.SourceFile => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
const specifier = (n: ts.Expression | undefined): string | null => (n !== undefined && ts.isStringLiteralLike(n) ? n.text : null);

/** Every import and re-export of a file that runs code, `import("x")` and `require("x")` anywhere in it included; what
 *  is imported only as a type is left out (it is erased). */
export function takenBy(text: string): Taken[] {
  const source = parsed("taken.ts", text);
  const out: Taken[] = [];
  for (const s of source.statements) {
    if (ts.isImportDeclaration(s)) {
      const from = specifier(s.moduleSpecifier);
      const clause = s.importClause;
      if (from === null) continue;
      if (clause === undefined) {
        out.push({ from, names: "all" });
        continue;
      }
      if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const bound = clause.namedBindings;
      if (clause.name !== undefined || (bound !== undefined && ts.isNamespaceImport(bound))) {
        out.push({ from, names: "all" });
        continue;
      }
      const names = bound === undefined ? [] : bound.elements.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
      if (names.length > 0) out.push({ from, names });
    } else if (ts.isExportDeclaration(s)) {
      const from = specifier(s.moduleSpecifier);
      const clause = s.exportClause;
      if (from === null || s.isTypeOnly) continue;
      if (clause === undefined || ts.isNamespaceExport(clause)) {
        out.push({ from, names: "all" });
        continue;
      }
      const names = clause.elements.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
      if (names.length > 0) out.push({ from, names });
    } else if (ts.isImportEqualsDeclaration(s) && !s.isTypeOnly && ts.isExternalModuleReference(s.moduleReference)) {
      const from = specifier(s.moduleReference.expression);
      if (from !== null) out.push({ from, names: "all" });
    }
  }
  const calls = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === "require"))) {
      const from = specifier(n.arguments[0]);
      if (from !== null) out.push({ from, names: "all" });
    }
    ts.forEachChild(n, calls);
  };
  calls(source);
  return out;
}

/** The names a statement of a file defines and exports itself (not by passing on another file's). */
function exportedHere(s: ts.Statement): string[] {
  if (ts.isExportDeclaration(s)) return s.moduleSpecifier === undefined && s.exportClause !== undefined && ts.isNamedExports(s.exportClause) ? s.exportClause.elements.map((e) => e.name.text) : [];
  if (ts.isExportAssignment(s)) return ["default"];
  const exported = ts.canHaveModifiers(s) && (ts.getModifiers(s) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  if (!exported) return [];
  const isDefault = (ts.getModifiers(s) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
  if (ts.isVariableStatement(s)) {
    const names: string[] = [];
    const bind = (n: ts.BindingName): void => {
      if (ts.isIdentifier(n)) names.push(n.text);
      else for (const e of n.elements) if (!ts.isOmittedExpression(e)) bind(e.name);
    };
    for (const d of s.declarationList.declarations) bind(d.name);
    return names;
  }
  if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isEnumDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isModuleDeclaration(s)) {
    const own = s.name !== undefined && ts.isIdentifier(s.name) ? [s.name.text] : [];
    return isDefault ? [...own, "default"] : own;
  }
  return [];
}

/** The repository's own packages, by the name an import gives: their entry file, and each further door a package opens
 *  beside it ("@app/shared/movement"). A door of many files ("./movements/*.json") holds no code and is left out. */
function packagesOf(): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const dir of readdirSync(join(REPO, "packages"))) {
    const json = join(REPO, "packages", dir, "package.json");
    if (!existsSync(json)) continue;
    const pkg: unknown = JSON.parse(readFileSync(json, "utf8"));
    if (typeof pkg !== "object" || pkg === null || !("name" in pkg) || typeof pkg.name !== "string") continue;
    const main = "main" in pkg && typeof pkg.main === "string" ? pkg.main : "./src/index.ts";
    out.set(pkg.name, join(REPO, "packages", dir, main));
    const doors: unknown = "exports" in pkg ? pkg.exports : null;
    if (typeof doors !== "object" || doors === null) continue;
    for (const [door, file] of Object.entries(doors)) {
      if (door !== "." && !door.includes("*") && typeof file === "string" && file.endsWith(".ts")) out.set(`${pkg.name}${door.slice(1)}`, join(REPO, "packages", dir, file));
    }
  }
  return out;
}

/** A relative import's file: "./x.js" is ./x.ts, unless a real x.js lies beside it, which is the one that runs. */
function fileOf(from: string, spec: string): string {
  const base = resolve(dirname(from), spec);
  for (const f of [base, base.replace(/\.js$/, ".ts"), `${base}.ts`, join(base, "index.ts")]) if (existsSync(f) && statSync(f).isFile()) return f;
  throw new Error(`keptReadings: ${spec}, imported by ${relative(REPO, from)}, is no file`);
}

/** The file that defines `name` among what `file` exports, following its re-exports. */
function definerOf(file: string, name: string, read: (f: string) => string): string | null {
  const source = parsed(file, read(file));
  if (source.statements.some((s) => exportedHere(s).includes(name))) return file;
  for (const s of source.statements) {
    if (!ts.isExportDeclaration(s) || s.isTypeOnly) continue;
    const spec = specifier(s.moduleSpecifier);
    if (spec === null || !spec.startsWith(".")) continue;
    const target = fileOf(file, spec);
    const clause = s.exportClause;
    if (clause === undefined) {
      const found = definerOf(target, name, read);
      if (found !== null) return found;
    } else if (ts.isNamespaceExport(clause)) {
      if (clause.name.text === name) return target;
    } else {
      const e = clause.elements.find((x) => x.name.text === name);
      if (e !== undefined) return definerOf(target, (e.propertyName ?? e.name).text, read);
    }
  }
  return null;
}

/** Every file of this repository whose code the body reading runs: `start` and, followed through every import that
 *  runs code, each file it imports; from another package of the repository only the file that defines each name taken
 *  (the whole package for `import *`). A package from outside the repository is left out. */
export function readingFiles(start: string = READING_FILE, read: (f: string) => string = (f) => readFileSync(f, "utf8")): string[] {
  const packages = packagesOf();
  const files = new Set<string>();
  const visit = (file: string): void => {
    if (files.has(file)) return;
    files.add(file);
    for (const taken of takenBy(read(file))) {
      if (taken.from.startsWith(".")) {
        visit(fileOf(file, taken.from));
        continue;
      }
      const entry = packages.get(taken.from);
      if (entry === undefined) {
        // A door of this repository that nobody opened is a mistake, never a package from outside to pass over.
        if (OWN_CODE.test(taken.from)) throw new Error(`keptReadings: ${taken.from}, imported by ${relative(REPO, file)}, is no door of a package here`);
        continue;
      }
      if (taken.names === "all") {
        visit(entry);
        continue;
      }
      for (const name of taken.names) {
        const found = definerOf(entry, name, read);
        if (found === null) throw new Error(`keptReadings: no file of ${taken.from} defines ${name}, imported by ${relative(REPO, file)}`);
        visit(found);
      }
    }
  };
  visit(start);
  return [...files].sort();
}

/** The files whose text is in the key of the code: the body reading's, and this file. */
export const codeFiles = (read: (f: string) => string = (f) => readFileSync(f, "utf8")): string[] => [...readingFiles(READING_FILE, read), THIS_FILE];

/** The key of the code: the body reading's files, this file, Node's version and the format's number. Line ends are
 *  read alike, so git writing a file with other line ends changes nothing. */
export function codeKey(
  files: readonly string[] | null = null,
  read: (f: string) => string = (f) => readFileSync(f, "utf8"),
  node: string = process.version,
  format: number = KEPT_FORMAT,
): string {
  const hash = createHash("sha256").update(`format ${String(format)}\0node ${node}\0`);
  for (const f of [...(files ?? codeFiles(read))].sort()) hash.update(`${relative(REPO, f).replaceAll("\\", "/")}\0${read(f).replaceAll("\r\n", "\n")}\0`);
  return hash.digest("hex");
}

// ── The disk ────────────────────────────────────────────────────────────────────────────
/** Where this code's readings are kept: a folder for each key of the code. */
export interface Place {
  readonly root: string;
  readonly code: string;
}

let here: Place | null | undefined;
/** This process's place, worked out once; null when readings are not kept. A key of the code that cannot be made is
 *  said once, and nothing is kept. */
function placeNow(): Place | null {
  if (here !== undefined) return here;
  if (!keepingOn()) return (here = null);
  try {
    here = { root: KEPT_DIR, code: codeKey() };
  } catch (e) {
    process.stderr.write(`Body readings are not kept in this run: ${e instanceof Error ? e.message : String(e)}\n`);
    here = null;
  }
  return here;
}

interface Kept {
  readonly key: string;
  readonly code: string;
  readonly steady: readonly SteadyBody[];
  readonly measured: readonly MeasuredBody[];
}

/** Whether a kept file holds a reading of `n` pictures, by its own words; whether it is the one asked for is checked
 *  after, by its keys. */
function isKept(x: unknown, n: number): x is Kept {
  if (typeof x !== "object" || x === null) return false;
  if (!("key" in x) || !("code" in x) || !("steady" in x) || !("measured" in x)) return false;
  return typeof x.key === "string" && typeof x.code === "string" && Array.isArray(x.steady) && Array.isArray(x.measured) && x.steady.length === n && x.measured.length === n;
}

/** A kept reading as a run: the checked bodies, which nothing kept needs, worked out only if asked for. */
function asRun(frames: readonly MovementFrame[], kept: Kept): Run {
  let checked: readonly CheckedBody[] | null = null;
  return {
    steady: kept.steady,
    measured: kept.measured,
    get checked(): readonly CheckedBody[] {
      checked ??= runChecks(frames);
      return checked;
    },
  };
}

const folderOf = (place: Place): string => join(place.root, place.code.slice(0, 24));

/** The kept reading of these pictures under this code, or null: none kept, another's, or a file that cannot be read. */
export function keptOf(frames: readonly MovementFrame[], place: Place, key: string = framesKey(frames)): Run | null {
  const file = join(folderOf(place), `${key}.bin`);
  if (!existsSync(file)) return null;
  try {
    const back: unknown = v8.deserialize(gunzipSync(readFileSync(file)));
    return isKept(back, frames.length) && back.key === key && back.code === place.code ? asRun(frames, back) : null;
  } catch {
    return null;
  }
}

/** At a run's first write and every `TIDY_EVERY` writes after it (a long run can keep 400 MB in 500): the readings of
 *  any other code deleted, and the oldest past `KEPT_MOST`. */
const TIDY_EVERY = 500;
function tidy(place: Place, most: number): void {
  const own = folderOf(place);
  try {
    for (const d of readdirSync(place.root)) if (join(place.root, d) !== own) rmSync(join(place.root, d), { recursive: true, force: true });
    const files = readdirSync(own).flatMap((name) => {
      const f = join(own, name);
      const { size, mtimeMs } = statSync(f);
      // Half written by a run stopped an hour or more ago: never named, so never read; deleted.
      if (name.endsWith(".part")) {
        if (Date.now() - mtimeMs > 3_600_000) rmSync(f, { force: true });
        return [];
      }
      return [{ f, size, mtimeMs }];
    });
    let size = files.reduce((n, x) => n + x.size, 0);
    if (size <= most) return;
    for (const x of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (size <= most * 0.75) break;
      rmSync(x.f, { force: true });
      size -= x.size;
    }
  } catch {
    // Another run tidying at the same time, or a file in use: tidied by the next run.
  }
}

let written = 0;
/** Keeps a reading of these pictures, at once: written whole and then named, so a run never reads half a file; a write
 *  that fails keeps nothing. Never on Node's own threads while the run goes on: a proof is one long piece of work that
 *  never gives them a turn, and every reading waited in memory (54v, measured: 7.2 GB in the lunge's proof). */
export function keep(frames: readonly MovementFrame[], run: Run, place: Place, key: string = framesKey(frames), most: number = KEPT_MOST): void {
  const own = folderOf(place);
  const file = join(own, `${key}.bin`);
  const part = `${file}.${String(process.pid)}.${String(written++)}.part`;
  try {
    mkdirSync(own, { recursive: true });
    if (written % TIDY_EVERY === 1) tidy(place, most);
    const kept: Kept = { key, code: place.code, steady: run.steady, measured: run.measured };
    writeFileSync(part, gzipSync(v8.serialize(kept), { level: 1 }));
    renameSync(part, file);
  } catch {
    rmSync(part, { force: true });
  }
}

/** A video's body reading: kept from an earlier run where the pictures and the code are the very same, else read now
 *  (and kept, on the laptop). `place`: where, for a test; null reads afresh and keeps nothing. */
export function readingOf(frames: readonly MovementFrame[], place: Place | null = placeNow()): Run {
  if (place === null) return readBody(frames);
  let key: string;
  try {
    key = framesKey(frames);
  } catch {
    return readBody(frames);
  }
  const kept = keptOf(frames, place, key);
  if (kept !== null) return kept;
  const fresh = readBody(frames);
  keep(frames, fresh, place, key);
  return fresh;
}

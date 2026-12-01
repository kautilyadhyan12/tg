// ROADMAP Stage 5 33b-iii-a — filling the lists and the nightly update, on real Postgres in a schema of
// its own: this file empties and refills its tables, and a machine's loaded list must not notice.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { Readable } from "node:stream";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { PackagedFileRefused, PackagedFileUnavailable, linesOf, readDailyFile, updatePackagedFoods, type PackagedSyncDeps } from "../src/modules/nutrition/packagedSync.js";
import { packagedRowsFor } from "../src/modules/nutrition/packagedRepo.js";
import { offProductOfDaily, offRowOf, type WrittenRow } from "../src/modules/nutrition/packagedRows.js";
import { offRowsOfFile, usdaRowsOfDir } from "../tools/packaged-files.js";
import { downloadStillCovered, fillPackagedList, PackagedListRefused, recordFullLoad } from "../tools/packaged-table.js";
import { OFF_LIST_LOCK, PackagedListBusy, applyDailyFile, packagedCodesFor, passOverDailyFile } from "../src/modules/nutrition/packagedRepo.js";
import { createMemoryRedis, type RedisLike } from "../src/redis.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const FIXTURES = join(import.meta.dirname, "fixtures", "packaged");
const DAILY = readFileSync(join(FIXTURES, "off-daily.jsonl"));
const SCHEMA = `packaged_test_${String(process.pid)}`;
const NEWLINE = String.fromCharCode(10);

/** A valid 13-digit code for the update's own test rows, in this schema alone. */
const codeOf = (n: number): string => {
  const body = `590${String(n).padStart(9, "0")}`;
  let sum = 0;
  for (const [at, digit] of Array.from(body).reverse().entries()) sum += Number(digit) * (at % 2 === 0 ? 3 : 1);
  return `${body}${String((10 - (sum % 10)) % 10)}`;
};
const dailyName = (from: number, to: number): string => `openfoodfacts_products_${String(from)}_${String(to)}.json.gz`;

/** Their server, from a table of paths: what each path answers, and which were asked. */
function fakeFetch(files: Record<string, Buffer | string | number>): { fetch: typeof fetch; asked: string[]; agents: string[] } {
  const asked: string[] = [];
  const agents: string[] = [];
  const fake = ((input: URL | string, init?: RequestInit) => {
    const path = input.toString().split("/").pop() ?? "";
    asked.push(path);
    agents.push(new Headers(init?.headers).get("user-agent") ?? "");
    const answer = files[path];
    if (answer === undefined) return Promise.resolve(new Response("no", { status: 404 }));
    if (typeof answer === "number") return Promise.resolve(new Response("no", { status: answer }));
    return Promise.resolve(new Response(answer));
  }) as typeof fetch;
  return { fetch: fake, asked, agents };
}

d("filling the lists and the nightly update (real Postgres)", () => {
  const owner = postgres(url ?? "", { prepare: false, max: 1 });
  const sql = postgres(url ?? "", { prepare: false, max: 3, connection: { search_path: SCHEMA } });
  const warned: object[] = [];
  const errors: object[] = [];
  const reported: Error[] = [];
  let redis: RedisLike = createMemoryRedis();
  const deps = (over: Partial<PackagedSyncDeps>): PackagedSyncDeps => ({
    sql,
    fetch: fakeFetch({}).fetch,
    userAgent: "AIHomeGym/1.0 (test)",
    now: () => new Date(1793500000 * 1000),
    log: { info: () => undefined, warn: (data) => { warned.push(data); }, error: (data) => { errors.push(data); } },
    redis,
    reportError: (err) => { reported.push(err); },
    ...over,
  });
  const count = async (table: "off_products" | "usda_branded_products"): Promise<number> => {
    const rows = await sql<{ n: string }[]>`SELECT count(*) AS n FROM ${sql(table)}`;
    return Number(rows[0]?.n ?? 0);
  };
  const load = async () => await fillPackagedList(sql, "off_products", offRowsOfFile(join(FIXTURES, "off-products.tsv")));

  beforeAll(async () => {
    await owner.unsafe(`CREATE SCHEMA "${SCHEMA}"`);
    for (const table of ["off_products", "usda_branded_products", "off_daily_files"]) {
      await owner.unsafe(`CREATE TABLE "${SCHEMA}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
    }
  }, 60_000);
  beforeEach(async () => {
    warned.length = 0;
    errors.length = 0;
    reported.length = 0;
    redis = createMemoryRedis();
    await sql`TRUNCATE off_products, usda_branded_products, off_daily_files`;
  }, 60_000);
  afterAll(async () => {
    await sql.end({ timeout: 5 });
    await owner.unsafe(`DROP SCHEMA "${SCHEMA}" CASCADE`);
    await owner.end({ timeout: 5 });
  }, 60_000);

  describe("the full import", () => {
    it("loads the real file, a NUL byte and all, and the row reads back whole", async () => {
      const report = await load();
      expect(report.read).toBe(27);
      expect(report.kept).toBe(await count("off_products"));
      expect(report.refused.store_only).toBe(5);
      expect(report.refused.bad_code).toBe(1);
      const { off } = await packagedRowsFor(sql, "7622210449283");
      expect(off).toMatchObject({ kcal: 467, servingSize: "20g", allergens: ["eggs", "gluten", "milk", "soybeans"], traces: ["eggs"], numbersFit: true });
      expect(off?.name.startsWith("Prince")).toBe(true);
      expect((await packagedRowsFor(sql, "8412600017975")).off).toMatchObject({ kcal: 524, allergens: [] });
    });

    it("a second run writes nothing: a real server's history stays small", async () => {
      await load();
      const again = await load();
      expect(again.written).toBe(0);
      expect(again.removed).toBe(0);
    });

    it("a product the file no longer holds is removed, a changed one is written", async () => {
      await load();
      await sql`UPDATE off_products SET kcal = 1 WHERE code = '3017620422003'`;
      await sql`INSERT INTO off_products (code, name, kcal, numbers_fit, allergens, traces, listed_as_typed) SELECT code, name, kcal, numbers_fit, allergens, traces, listed_as_typed FROM jsonb_populate_recordset(NULL::off_products, ${JSON.stringify([{ code: "5901234123457", name: "Gone", kcal: 1, numbers_fit: true, allergens: [], traces: [], listed_as_typed: [] }])}::text::jsonb)`;
      const report = await load();
      expect(report.written).toBe(1);
      expect(report.removed).toBe(1);
      expect((await packagedRowsFor(sql, "3017620422003")).off?.kcal).toBe(539);
    });

    it("a file far smaller than the list is a bad file: nothing changes", async () => {
      await load();
      const before = await count("off_products");
      async function* few() {
        yield* (async function* () {
          for await (const row of offRowsOfFile(join(FIXTURES, "off-products.tsv"))) {
            if ("row" in row && row.row.code === "3017620422003") yield row;
          }
        })();
      }
      await expect(fillPackagedList(sql, "off_products", few())).rejects.toBeInstanceOf(PackagedListRefused);
      expect(await count("off_products")).toBe(before);
    });

    it("a file whose columns have changed is refused before a row is written", async () => {
      const report = fillPackagedList(sql, "off_products", offRowsOfFile(join(FIXTURES, "usda-food.csv")));
      await expect(report).rejects.toThrow(/has changed/);
      expect(await count("off_products")).toBe(0);
    });

    it("loads the JSONL export through the daily file's own reader, its estimates never read as a label", async () => {
      await fillPackagedList(sql, "off_products", offRowsOfFile(join(FIXTURES, "off-daily.jsonl")));
      expect((await packagedRowsFor(sql, "8718452980437")).off).toMatchObject({ kcal: 113 });
      expect((await packagedRowsFor(sql, "0194346516261")).off).toBeNull();
    });

    it("fills USDA's list from its three real files", async () => {
      const report = await fillPackagedList(sql, "usda_branded_products", usdaRowsOfDir(FIXTURES));
      expect(report.kept).toBeGreaterThanOrEqual(5);
      expect((await packagedRowsFor(sql, "0051000198808")).usda).toMatchObject({ servingSize: "1 CUP (240 mL)", numbersFit: true });
    });
  });

  describe("the nightly update", () => {
    const A = dailyName(1793000000, 1793086400);
    const B = dailyName(1793086400, 1793172800);
    const index = `${B}${NEWLINE}${A}${NEWLINE}`;

    it("the full import writes each list's search words, and Open Food Facts' scan counts", async () => {
      await load();
      await fillPackagedList(sql, "usda_branded_products", usdaRowsOfDir(FIXTURES));
      const [off] = await sql<{ blank: string; scanned: string }[]>`SELECT count(*) FILTER (WHERE search_text = '') AS blank, count(*) FILTER (WHERE scans > 0) AS scanned FROM off_products`;
      const [usda] = await sql<{ blank: string; n: string }[]>`SELECT count(*) FILTER (WHERE search_text = '') AS blank, count(*) AS n FROM usda_branded_products`;
      expect(off?.blank).toBe("0");
      expect(Number(off?.scanned)).toBeGreaterThan(0);
      expect(usda?.blank).toBe("0");
      expect(Number(usda?.n)).toBeGreaterThan(0);
    });

    it("a product it writes can be searched for, and a line with no scan count takes none away", async () => {
      const row = (scans: number, name: string): WrittenRow => {
        const read = offRowOf(offProductOfDaily({ code: "5449000000996", product_name: name, unique_scans_n: scans === 0 ? undefined : scans, nutrition: { aggregated_set: { per: "100ml", nutrients: { "energy-kcal": { value: 42 } } } } }));
        if (!("row" in read)) throw new Error("kept");
        return read.row;
      };
      await applyDailyFile(sql, { name: "one.json.gz", toSecond: 1, products: 1 }, [row(619, "Zqxsync cola")], []);
      expect(await packagedCodesFor(sql, "zqxsync", 5)).toEqual(["5449000000996"]);
      await applyDailyFile(sql, { name: "two.json.gz", toSecond: 2, products: 1 }, [row(0, "Zqxrenamed cola")], []);
      expect(await packagedCodesFor(sql, "zqxsync", 5)).toEqual([]);
      expect(await packagedCodesFor(sql, "zqxrenamed", 5)).toEqual(["5449000000996"]);
      const [kept] = await sql<{ scans: number }[]>`SELECT scans FROM off_products WHERE code = '5449000000996'`;
      expect(kept?.scans).toBe(619);
      await sql`DELETE FROM off_products WHERE code = '5449000000996'`;
      await sql`DELETE FROM off_daily_files WHERE name IN ('one.json.gz', 'two.json.gz')`;
    });

    it("does nothing and asks nobody while the list has never been loaded", async () => {
      const server = fakeFetch({ "index.txt": index });
      expect(await updatePackagedFoods(deps({ fetch: server.fetch }))).toMatchObject({ outcome: "not_loaded", files: 0 });
      expect(server.asked).toEqual([]);
    });

    it("applies the real file, oldest first, says who it is, and marks what lost its numbers to check the pack", async () => {
      await load();
      await sql`INSERT INTO off_products (code, name, kcal, numbers_fit, allergens, traces, listed_as_typed) SELECT code, name, kcal, numbers_fit, allergens, traces, listed_as_typed FROM jsonb_populate_recordset(NULL::off_products, ${JSON.stringify([{ code: "0194346516261", name: "Had numbers", kcal: 76, numbers_fit: true, allergens: [], traces: [], listed_as_typed: [] }])}::text::jsonb)`;
      const server = fakeFetch({ "index.txt": index, [A]: gzipSync(DAILY), [B]: gzipSync(Buffer.alloc(0)) });
      const report = await updatePackagedFoods(deps({ fetch: server.fetch }));
      expect(report).toMatchObject({ outcome: "updated", files: 2 });
      expect(server.asked).toEqual(["index.txt", A, B]);
      expect(server.agents[0]).toBe("AIHomeGym/1.0 (test)");
      expect((await packagedRowsFor(sql, "8718452980437")).off).toMatchObject({ kcal: 113 });
      // Only their estimates now: the row stays, its numbers marked, its allergens the edit's.
      expect((await packagedRowsFor(sql, "0194346516261")).off).toMatchObject({ name: "Organic Immune Support Mango & Kiwi Puree with Banana, Coconut & O · bettergoods", kcal: 76, numbersFit: false, allergens: [] });
      expect(report.demoted).toBeGreaterThanOrEqual(1);
    });

    it("the worst thing: an edit that takes the numbers away keeps the row, and takes the edit's allergens", async () => {
      await load();
      const code = codeOf(70_001);
      const kept = offRowOf(offProductOfDaily({ code, product_name: "Milk chocolate", allergens_tags: ["en:milk"], nutrition: { aggregated_set: { per: "100g", nutrients: { "energy-kcal": { value: 535, unit: "kcal", source: "packaging" }, proteins: { value: 7.6, unit: "g", source: "packaging" }, carbohydrates: { value: 59, unit: "g", source: "packaging" }, fat: { value: 30, unit: "g", source: "packaging" } } } } }));
      if (!("row" in kept)) throw new Error("not kept");
      await applyDailyFile(sql, { name: "day0.json.gz", toSecond: 1, products: 1 }, [kept.row], []);
      // Tonight's edit: no energy at all, and somebody added soy to the allergens.
      const edit = JSON.stringify({ code, product_name: "Milk chocolate", allergens_tags: ["en:milk", "en:soybeans"], traces_tags: ["en:nuts", "may contain wheat"], nutrition: { aggregated_set: { per: "100g", nutrients: { proteins: { value: 7.6, unit: "g", source: "packaging" } } } } });
      const server = fakeFetch({ "index.txt": A, [A]: gzipSync(Buffer.from(edit)) });
      expect(await updatePackagedFoods(deps({ fetch: server.fetch }))).toMatchObject({ outcome: "updated", files: 1, removed: 0, demoted: 1 });
      expect((await packagedRowsFor(sql, code)).off).toMatchObject({ kcal: 535, numbersFit: false, allergens: ["milk", "soybeans"], traces: ["nuts"], listedAsTyped: ["may contain wheat"] });
    });

    it("run twice, or by two at once, a file is applied once", async () => {
      await load();
      const server = fakeFetch({ "index.txt": index, [A]: gzipSync(DAILY), [B]: gzipSync(DAILY) });
      const both = await Promise.all([updatePackagedFoods(deps({ fetch: server.fetch })), updatePackagedFoods(deps({ fetch: server.fetch }))]);
      const applied = both.reduce((sum, r) => sum + r.files, 0);
      expect(applied).toBe(2);
      const rows = await sql<{ name: string }[]>`SELECT name FROM off_daily_files WHERE name LIKE 'openfoodfacts%'`;
      expect(rows).toHaveLength(2);
      const third = fakeFetch({ "index.txt": index });
      expect(await updatePackagedFoods(deps({ fetch: third.fetch }))).toMatchObject({ outcome: "up_to_date", files: 0 });
      expect(third.asked).toEqual(["index.txt"]);
    });

    it("a file of nothing usable changes nothing: yesterday's rows stay", async () => {
      await load();
      const before = await count("off_products");
      const junk = Array.from({ length: 300 }, (_, at) => JSON.stringify({ code: `59012341234${String(at % 10)}7`, product_name: "No numbers" })).join(NEWLINE);
      const server = fakeFetch({ "index.txt": A, [A]: gzipSync(Buffer.from(junk)) });
      await expect(updatePackagedFoods(deps({ fetch: server.fetch }))).rejects.toBeInstanceOf(PackagedFileRefused);
      expect(await count("off_products")).toBe(before);
      expect(await sql`SELECT 1 FROM off_daily_files WHERE name = ${A}`).toHaveLength(0);
    });

    it("a file that is not their shape, or broken packing, changes nothing", async () => {
      await load();
      const before = await count("off_products");
      const notJson = Array.from({ length: 300 }, () => "<html>maintenance</html>").join(NEWLINE);
      await expect(updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": A, [A]: gzipSync(Buffer.from(notJson)) }).fetch }))).rejects.toBeInstanceOf(PackagedFileRefused);
      await expect(updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": A, [A]: Buffer.from("not gzip") }).fetch }))).rejects.toBeInstanceOf(PackagedFileRefused);
      await expect(updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": A, [A]: 503 }).fetch }))).rejects.toBeInstanceOf(PackagedFileUnavailable);
      await expect(updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": 503 }).fetch }))).rejects.toBeInstanceOf(PackagedFileRefused);
      await expect(updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": "<html>nothing here</html>" }).fetch }))).rejects.toBeInstanceOf(PackagedFileRefused);
      expect(await count("off_products")).toBe(before);
    });

    it("a list of 100,000 is never emptied by one file: the file is refused and nothing changes", async () => {
      await load();
      await sql`INSERT INTO off_products (code, name, kcal, numbers_fit, allergens, traces, listed_as_typed)
        SELECT '7' || lpad(n::text, 12, '0'), 'Held', 100, true, '{}', '{}', '{}' FROM generate_series(1, 25000) n`;
      const before = await count("off_products");
      const wipe = Array.from({ length: 25_000 }, (_, at) => JSON.stringify({ code: codeOf(at), product_name: "No numbers" }));
      const keep = Array.from({ length: 10_000 }, (_, at) => JSON.stringify({ code: codeOf(50_000 + at), product_name: "Kept", nutrition: { aggregated_set: { per: "100g", nutrients: { "energy-kcal": { value: 100, unit: "kcal", source: "packaging" } } } } }));
      const server = fakeFetch({ "index.txt": A, [A]: gzipSync(Buffer.from([...wipe, ...keep].join(NEWLINE))) });
      await expect(updatePackagedFoods(deps({ fetch: server.fetch }))).rejects.toBeInstanceOf(PackagedFileRefused);
      expect(await count("off_products")).toBe(before);
    }, 60_000);

    it("a wrong name in their list cannot stop the update for good: it is passed over and said", async () => {
      await load();
      const future = dailyName(1793086400, 2147483647);
      const tooBig = dailyName(1793086400, 99999999999);
      const backwards = dailyName(1793172800, 1793086400);
      const server = fakeFetch({ "index.txt": [future, tooBig, backwards, A].join(NEWLINE), [A]: gzipSync(DAILY) });
      expect(await updatePackagedFoods(deps({ fetch: server.fetch }))).toMatchObject({ outcome: "updated", files: 1 });
      expect(server.asked).toEqual(["index.txt", A]);
      expect(warned.length).toBeGreaterThan(0);
      const next = fakeFetch({ "index.txt": B, [B]: gzipSync(DAILY) });
      expect(await updatePackagedFoods(deps({ fetch: next.fetch }))).toMatchObject({ outcome: "updated", files: 1 });
    });

    it("an emoji across a limit, or half of one, does not block the file or the ones after it", async () => {
      await load();
      const half = String.fromCharCode(0x5c) + "ud83d";
      const line = (code: string, name: string) => `{"code":"${code}","product_name":"${name}","nutrition":{"aggregated_set":{"per":"100g","nutrients":{"energy-kcal":{"value":100,"unit":"kcal","source":"packaging"}}}}}`;
      const body = [line(codeOf(1), `${"a".repeat(79)}😀`), line(codeOf(2), `Biscuits ${half}`)].join(NEWLINE);
      const server = fakeFetch({ "index.txt": A, [A]: gzipSync(Buffer.from(body)) });
      expect(await updatePackagedFoods(deps({ fetch: server.fetch }))).toMatchObject({ outcome: "updated", files: 1, written: 2 });
      expect((await packagedRowsFor(sql, codeOf(2))).off?.name).toBe("Biscuits");
    });

    it("a repeat full import does not undo a night: the days after it are applied again", async () => {
      await load();
      const code = "8718452980437";
      const night1 = fakeFetch({ "index.txt": A, [A]: gzipSync(DAILY) });
      await updatePackagedFoods(deps({ fetch: night1.fetch }));
      expect((await packagedRowsFor(sql, code)).off?.kcal).toBe(113);
      // An older download, then the import: the row goes back, and the import's mark is before that night.
      await sql`UPDATE off_products SET kcal = 1 WHERE code = ${code}`;
      await recordFullLoad(sql, new Date((1793086400 + 3600 - 24 * 3600) * 1000));
      const night2 = fakeFetch({ "index.txt": A, [A]: gzipSync(DAILY) });
      expect(await updatePackagedFoods(deps({ fetch: night2.fetch }))).toMatchObject({ outcome: "updated", files: 1 });
      expect((await packagedRowsFor(sql, code)).off?.kcal).toBe(113);
    });

    it("a file naming a time over an hour ahead is passed over, and never becomes the mark", async () => {
      const ahead = `openfoodfacts_products_${String(1793500000)}_${String(1793500000 + 2 * 3600)}.json.gz`;
      const night = fakeFetch({ "index.txt": ahead });
      await updatePackagedFoods(deps({ fetch: night.fetch })).catch(() => undefined);
      const rows = await sql<{ name: string }[]>`SELECT name FROM off_daily_files WHERE name = ${ahead}`;
      expect(rows).toEqual([]);
    });

    it("empty lines count: a small file that unpacks to nothing but them is refused", async () => {
      async function* blanks(): AsyncGenerator<Buffer> {
        for (let i = 0; i < 11; i++) { await Promise.resolve(); yield Buffer.alloc(0); }
      }
      await expect(readDailyFile(blanks(), 10)).rejects.toBeInstanceOf(PackagedFileRefused);
    });

    it("the update and a full import never run together: whichever comes second stops and says so", async () => {
      const holder = postgres(url ?? "", { prepare: false, max: 1 });
      try {
        await holder.begin(async (tx) => {
          await tx`SELECT pg_advisory_xact_lock(${OFF_LIST_LOCK})`;
          await expect(fillPackagedList(sql, "off_products", offRowsOfFile(join(FIXTURES, "off-products.tsv")))).rejects.toBeInstanceOf(PackagedListRefused);
          await expect(applyDailyFile(sql, { name: "lock-test.json.gz", toSecond: 1, products: 0 }, [], [])).rejects.toBeInstanceOf(PackagedListBusy);
        });
      } finally {
        await holder.end();
      }
    });

    it("a load's mark is the download's date, a day back, in the load's own commit", async () => {
      const made = new Date((1793086400 + 5 * 24 * 3600) * 1000);
      await fillPackagedList(sql, "off_products", offRowsOfFile(join(FIXTURES, "off-products.tsv")), made);
      const [row] = await sql<{ to_second: string }[]>`SELECT to_second FROM off_daily_files WHERE name = ${`full_${made.toISOString()}`}`;
      expect(Number(row?.to_second)).toBe(1793086400 + 4 * 24 * 3600);
      expect(downloadStillCovered(new Date((1000 * 1000 + 24 * 3600) * 1000), 1000 * 1000)).toBe(true);
      expect(downloadStillCovered(new Date(1000 * 1000), 1000 * 1000)).toBe(false);
    });

    describe("a real download over a real connection", () => {
      const started: Server[] = [];
      const serve = async (answer: (path: string, res: import("node:http").ServerResponse) => void): Promise<typeof fetch> => {
        const server = createServer((req, res) => { answer(req.url ?? "", res); });
        await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
        started.push(server);
        const { port } = server.address() as AddressInfo;
        return ((input: URL | string, init?: RequestInit) => fetch(input.toString().replace(/^https:[/][/][^/]+/, `http://127.0.0.1:${String(port)}`), init)) as typeof fetch;
      };
      afterAll(() => { for (const server of started) server.closeAllConnections(); });
      const gzipped = gzipSync(DAILY);
      const quick = { fetchMs: 300 };
      const settle = () => new Promise((resolve) => setTimeout(resolve, 600));

      it("a connection cut midway fails the night and leaves the worker running", async () => {
        await load();
        const f = await serve((path, res) => {
          if (path.endsWith("index.txt")) { res.end(A); return; }
          res.writeHead(200, { "content-length": String(gzipped.length) });
          res.write(gzipped.subarray(0, 1000));
          setTimeout(() => { res.destroy(); }, 20);
        });
        await expect(updatePackagedFoods(deps({ fetch: f, limits: quick }))).rejects.toThrow();
        await settle();
        expect(await sql`SELECT 1 FROM off_daily_files WHERE name = ${A}`).toHaveLength(0);
      });

      it("a server that stalls fails the night at its time limit and leaves the worker running", async () => {
        await load();
        const f = await serve((path, res) => {
          if (path.endsWith("index.txt")) { res.end(A); return; }
          res.writeHead(200);
          res.write(gzipped.subarray(0, 1000));
        });
        await expect(updatePackagedFoods(deps({ fetch: f, limits: quick }))).rejects.toThrow();
        await settle();
      });

      it("an endless line is refused, and the download it left is closed", async () => {
        await load();
        const f = await serve((path, res) => {
          if (path.endsWith("index.txt")) { res.end(A); return; }
          res.writeHead(200);
          res.end(gzipSync(Buffer.alloc(2_000_000, 97)));
        });
        await expect(updatePackagedFoods(deps({ fetch: f, limits: { ...quick, lineBytes: 1000 } }))).rejects.toBeInstanceOf(PackagedFileRefused);
        await settle();
      });

      it.each<[string, Record<string, number>]>([
        ["more packed bytes than any day, whatever its header says", { packedBytes: 100 }],
        ["more unpacked bytes than any day", { unpackedBytes: 1000 }],
        ["more lines than any day", { lines: 2 }],
      ])("%s is refused", async (_name, limits) => {
        await load();
        const f = await serve((path, res) => {
          if (path.endsWith("index.txt")) { res.end(A); return; }
          res.writeHead(200);
          res.end(gzipped);
        });
        await expect(updatePackagedFoods(deps({ fetch: f, limits }))).rejects.toBeInstanceOf(PackagedFileRefused);
      });

      it("a list of files past any real size is refused", async () => {
        await load();
        const f = await serve((_path, res) => { res.writeHead(200); res.end(Buffer.alloc(100_000, 97)); });
        await expect(updatePackagedFoods(deps({ fetch: f, limits: { indexBytes: 1000 } }))).rejects.toBeInstanceOf(PackagedFileRefused);
      });

      it("a real day through a real connection is applied", async () => {
        await load();
        const f = await serve((path, res) => {
          if (path.endsWith("index.txt")) { res.end(A); return; }
          res.writeHead(200);
          res.end(gzipped);
        });
        expect(await updatePackagedFoods(deps({ fetch: f }))).toMatchObject({ outcome: "updated", files: 1 });
      });
    });

    it("skips days the full import already holds", async () => {
      await load();
      await recordFullLoad(sql, new Date((1793172800 + 3 * 24 * 3600) * 1000));
      const server = fakeFetch({ "index.txt": index });
      expect(await updatePackagedFoods(deps({ fetch: server.fetch }))).toMatchObject({ outcome: "up_to_date", gap: false });
      expect(server.asked).toEqual(["index.txt"]);
    });

    describe("a file refused night after night (the food hunt's E6)", () => {
      const junk = gzipSync(Buffer.from(Array.from({ length: 300 }, () => "<html>maintenance</html>").join(NEWLINE)));
      const night = (n: number) => () => new Date((1793500000 + n * 24 * 3600) * 1000);

      it("refused on one night and two, the night fails; the third, it is passed over, Kd hears, and the next file is applied", async () => {
        await load();
        const server = fakeFetch({ "index.txt": index, [A]: junk, [B]: gzipSync(DAILY) });
        await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(0) }))).rejects.toBeInstanceOf(PackagedFileRefused);
        // A second run on the same night counts the same night once.
        await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(0) }))).rejects.toBeInstanceOf(PackagedFileRefused);
        await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(1) }))).rejects.toBeInstanceOf(PackagedFileRefused);
        expect(server.asked.filter((name) => name === B)).toEqual([]);
        expect(await sql`SELECT 1 FROM off_daily_files WHERE name = ${A}`).toHaveLength(0);
        const third = await updatePackagedFoods(deps({ fetch: server.fetch, now: night(2) }));
        expect(third).toMatchObject({ outcome: "updated", files: 1, passedOver: 1 });
        const [passed] = await sql<{ products: number; written: number; removed: number }[]>`SELECT products, written, removed FROM off_daily_files WHERE name = ${A}`;
        expect(passed).toEqual({ products: 0, written: 0, removed: 0 });
        expect(await sql`SELECT 1 FROM off_daily_files WHERE name = ${B}`).toHaveLength(1);
        expect(reported.map((e) => e.message)).toEqual([`packaged update: ${A} passed over after 3 refusals; run the full import`]);
        expect(errors).toHaveLength(1);
        // The next night finds both recorded, and asks for neither.
        const next = fakeFetch({ "index.txt": index });
        expect(await updatePackagedFoods(deps({ fetch: next.fetch, now: night(3) }))).toMatchObject({ outcome: "up_to_date", files: 0, passedOver: 0 });
      });

      it("broken packing is the file's own fault, and counts the same way", async () => {
        await load();
        const server = fakeFetch({ "index.txt": index, [A]: Buffer.from("not gzip"), [B]: gzipSync(DAILY) });
        for (const n of [0, 1]) await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(n) }))).rejects.toBeInstanceOf(PackagedFileRefused);
        expect(await updatePackagedFoods(deps({ fetch: server.fetch, now: night(2) }))).toMatchObject({ files: 1, passedOver: 1 });
      });

      it("their server failing to send a file is never counted: on the fourth night it answers, and its edit is applied", async () => {
        await load();
        const code = codeOf(70_002);
        await sql`INSERT INTO off_products (code, name, kcal, numbers_fit, allergens, traces, listed_as_typed) VALUES (${code}, 'Biscuits', 480, true, '{milk}', '{}', '{}')`;
        for (const [n, status] of [[0, 503], [1, 502], [2, 429]] as const) {
          await expect(updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": A, [A]: status }).fetch, now: night(n) }))).rejects.toBeInstanceOf(PackagedFileUnavailable);
        }
        expect(await sql`SELECT 1 FROM off_daily_files WHERE name = ${A}`).toHaveLength(0);
        const edit = JSON.stringify({ code, product_name: "Biscuits", allergens_tags: ["en:milk", "en:peanuts"], nutrition: { aggregated_set: { per: "100g", nutrients: { "energy-kcal": { value: 480, unit: "kcal", source: "packaging" } } } } });
        expect(await updatePackagedFoods(deps({ fetch: fakeFetch({ "index.txt": A, [A]: gzipSync(Buffer.from(edit)) }).fetch, now: night(3) }))).toMatchObject({ files: 1, passedOver: 0 });
        expect((await packagedRowsFor(sql, code)).off?.allergens).toEqual(["milk", "peanuts"]);
        expect(reported).toEqual([]);
      });

      it("two runs on the third night: one record, one email, neither fails", async () => {
        await load();
        const server = fakeFetch({ "index.txt": index, [A]: junk, [B]: gzipSync(DAILY) });
        for (const n of [0, 1]) await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(n) }))).rejects.toBeInstanceOf(PackagedFileRefused);
        const both = await Promise.all([updatePackagedFoods(deps({ fetch: server.fetch, now: night(2) })), updatePackagedFoods(deps({ fetch: server.fetch, now: night(2) }))]);
        expect(both.reduce((sum, r) => sum + r.passedOver, 0)).toBe(1);
        expect(both.reduce((sum, r) => sum + r.files, 0)).toBe(1);
        expect(reported).toHaveLength(1);
        expect(await sql`SELECT 1 FROM off_daily_files WHERE name = ${A}`).toHaveLength(1);
      });

      it("a good read of a file another run of the night passed over still applies it", async () => {
        await load();
        expect(await passOverDailyFile(sql, { name: A, toSecond: 1793086400 })).toBe(true);
        const code = codeOf(70_003);
        const edit = JSON.stringify({ code, product_name: "Wafers", allergens_tags: ["en:soybeans"], nutrition: { aggregated_set: { per: "100g", nutrients: { "energy-kcal": { value: 500, unit: "kcal", source: "packaging" } } } } });
        const read = await readDailyFile(linesOf(Readable.from([Buffer.from(edit)])));
        expect(await applyDailyFile(sql, { name: A, toSecond: 1793086400, products: read.products }, read.rows, read.removeCodes, read.demote)).toEqual({ written: 1, removed: 0, demoted: 0 });
        expect((await packagedRowsFor(sql, code)).off?.allergens).toEqual(["soybeans"]);
        // Once applied, never again.
        expect(await applyDailyFile(sql, { name: A, toSecond: 1793086400, products: read.products }, read.rows, read.removeCodes, read.demote)).toBeNull();
      });

      it("but never once a newer file has been applied: an older file is not written over a newer one", async () => {
        await load();
        expect(await passOverDailyFile(sql, { name: A, toSecond: 1793086400 })).toBe(true);
        const code = codeOf(70_004);
        const line = (kcal: number, allergens: string[]) => JSON.stringify({ code, product_name: "Wafers", allergens_tags: allergens, nutrition: { aggregated_set: { per: "100g", nutrients: { "energy-kcal": { value: kcal, unit: "kcal", source: "packaging" } } } } });
        const newer = await readDailyFile(linesOf(Readable.from([Buffer.from(line(450, ["en:milk", "en:eggs"]))])));
        expect(await applyDailyFile(sql, { name: B, toSecond: 1793172800, products: newer.products }, newer.rows, newer.removeCodes, newer.demote)).not.toBeNull();
        const older = await readDailyFile(linesOf(Readable.from([Buffer.from(line(400, ["en:milk"]))])));
        expect(await applyDailyFile(sql, { name: A, toSecond: 1793086400, products: older.products }, older.rows, older.removeCodes, older.demote)).toBeNull();
        expect((await packagedRowsFor(sql, code)).off).toMatchObject({ kcal: 450, allergens: ["milk", "eggs"] });
      });

      it("a file that answers 404 is counted the same way", async () => {
        await load();
        const server = fakeFetch({ "index.txt": index, [B]: gzipSync(DAILY) });
        for (const n of [0, 1]) await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(n) }))).rejects.toBeInstanceOf(PackagedFileRefused);
        expect(await updatePackagedFoods(deps({ fetch: server.fetch, now: night(2) }))).toMatchObject({ files: 1, passedOver: 1 });
      });

      it("Redis not answering: the night fails, and no file is ever passed over on a count it could not read", async () => {
        await load();
        const down: RedisLike = { ...createMemoryRedis(), setNx: () => Promise.resolve(null), get: () => Promise.resolve(null) };
        const server = fakeFetch({ "index.txt": index, [A]: junk, [B]: gzipSync(DAILY) });
        for (const n of [0, 1, 2, 3, 4]) await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(n), redis: down }))).rejects.toBeInstanceOf(PackagedFileRefused);
        expect(await sql`SELECT 1 FROM off_daily_files`).toHaveLength(0);
        expect(reported).toEqual([]);
      });

      it("a fault that is not the file's (a full import running) is never counted", async () => {
        await load();
        const server = fakeFetch({ "index.txt": A, [A]: gzipSync(DAILY) });
        const holder = postgres(url ?? "", { prepare: false, max: 1 });
        try {
          await holder.begin(async (tx) => {
            await tx`SELECT pg_advisory_xact_lock(${OFF_LIST_LOCK})`;
            for (const n of [0, 1, 2]) await expect(updatePackagedFoods(deps({ fetch: server.fetch, now: night(n) }))).rejects.toBeInstanceOf(PackagedListBusy);
          });
        } finally {
          await holder.end();
        }
        for (const n of [0, 1, 2]) expect(await redis.get(`packaged:refused:${A}:${night(n)().toISOString().slice(0, 10)}`)).toBeNull();
        expect(await updatePackagedFoods(deps({ fetch: server.fetch, now: night(3) }))).toMatchObject({ files: 1, passedOver: 0 });
      }, 120_000);
    });

    it("says when days were missed, and still applies what there is", async () => {
      await load();
      await recordFullLoad(sql, new Date((1793000000 - 5 * 24 * 3600) * 1000));
      const server = fakeFetch({ "index.txt": index, [A]: gzipSync(DAILY), [B]: gzipSync(Buffer.alloc(0)) });
      expect(await updatePackagedFoods(deps({ fetch: server.fetch }))).toMatchObject({ outcome: "updated", files: 2, gap: true });
      expect(warned).toHaveLength(1);
    });
  });
});

// The meal scanner's daily check (food hunt 2026-11-30, A1): the key that expired on 27 Nov 2026 told
// nobody for three days. A key or model OpenAI refuses reaches Sentry; an outage is logged only; a
// server with no key says so in the log only. OpenAI is a stand-in here: nothing leaves the laptop.
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { runScannerCheck, type ScannerCheckDeps } from "../src/modules/nutrition/scannerCheck.js";
import { SCANNER_CHECK_TIMEOUT_MS } from "../src/modules/nutrition/vision.adapter.js";

const KEY = "scanner-check-test-key"; // gitleaks:allow

function harness(answer: () => Promise<Response>, key: string | null = KEY) {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const lines: { level: "info" | "warn" | "error"; data: object }[] = [];
  const reports: Error[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    asked.push({ url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url, init });
    return answer();
  };
  const deps: ScannerCheckDeps = {
    config: { MEAL_VISION_MODEL: "gpt-6-luna", ...(key === null ? {} : { OPENAI_API_KEY: key }) },
    fetchImpl,
    log: {
      info: (data) => { lines.push({ level: "info", data }); },
      warn: (data) => { lines.push({ level: "warn", data }); },
      error: (data) => { lines.push({ level: "error", data }); },
    },
    reportError: (err) => { reports.push(err); },
  };
  return { deps, asked, lines, reports };
}

const reply = (status: number) => () => Promise.resolve(new Response(JSON.stringify(status === 200 ? { id: "gpt-6-luna", object: "model", owned_by: "openai" } : { error: { message: "stand-in", code: "stand_in" } }), { status, headers: { "content-type": "application/json" } }));

describe("the meal scanner's daily check", () => {
  it.each([
    ["the key and model answer", reply(200), "ok", "info", null],
    ["a key OpenAI does not take (wrong, expired, revoked)", reply(401), "refused", "error", "meal scanner check: HTTP 401"],
    ["a key without the right to the model", reply(403), "refused", "error", "meal scanner check: HTTP 403"],
    ["a model OpenAI no longer serves", reply(404), "refused", "error", "meal scanner check: HTTP 404"],
    ["OpenAI's rate limit, or the credit used up", reply(429), "unavailable", "warn", null],
    ["a fault of OpenAI's own", reply(500), "unavailable", "warn", null],
    ["no answer at all (the network, the timeout)", () => Promise.reject(new Error("network")), "unavailable", "warn", null],
  ] as const)("%s", async (_, answer, kind, level, report) => {
    const h = harness(answer);
    const found = await runScannerCheck(h.deps);
    expect(found.kind).toBe(kind);
    expect(h.lines).toHaveLength(1);
    expect(h.lines[0]).toMatchObject({ level, data: { event: "nutrition.scanner_check", result: kind, model: "gpt-6-luna" } });
    expect(h.reports.map((e) => e.message)).toEqual(report === null ? [] : [report]);
    // One question, of the model alone: its name and the key, nothing of a person, and a timeout of its own.
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]?.url).toBe("https://api.openai.com/v1/models/gpt-6-luna");
    expect(h.asked[0]?.init?.method).toBe("GET");
    expect(h.asked[0]?.init?.body).toBeUndefined();
    expect(h.asked[0]?.init?.headers).toEqual({ authorization: `Bearer ${KEY}` });
    expect(h.asked[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    // The key never reaches the log or Sentry.
    expect(JSON.stringify([h.lines, h.reports.map((e) => e.message)])).not.toContain(KEY);
  });

  it("a server with no key asks nothing, sends nothing to Sentry, and says so in the log", async () => {
    const h = harness(reply(200), null);
    expect(await runScannerCheck(h.deps)).toEqual({ kind: "off" });
    expect(h.asked).toEqual([]);
    expect(h.reports).toEqual([]);
    expect(h.lines).toEqual([{ level: "warn", data: { event: "nutrition.scanner_off" } }]);
  });

  it("waits at most 15 seconds for OpenAI", () => {
    expect(SCANNER_CHECK_TIMEOUT_MS).toBe(15_000);
  });

  it("the worker names it, schedules it once a day, and runs it with the scrubbed Sentry report", async () => {
    const worker = await readFile(new URL("../src/worker.ts", import.meta.url), "utf8");
    expect(worker).toContain('export const NUTRITION_SCANNER_CHECK_JOB = "nutrition.scanner_check";');
    expect(worker).toContain("job.name !== NUTRITION_SCANNER_CHECK_JOB &&");
    expect(worker).toMatch(/upsertJobScheduler\(\s+NUTRITION_SCANNER_CHECK_JOB,\s+\{ pattern: "54 6 \* \* \*" \}/);
    expect(worker).toMatch(/if \(job\.name === NUTRITION_SCANNER_CHECK_JOB\) \{\s+const found = await runScannerCheck\(\{\s+config,\s+fetchImpl: fetch,/);
    // Its refusal reaches Sentry, through the scrubber, under the job's name (round one, T5).
    expect(worker).toMatch(/runScannerCheck\(\{\s+config,\s+fetchImpl: fetch,\s+log,\s+reportError: \(err\) => \{\s+Sentry\.captureException\(scrubbedForSentry\(err\), \{ tags: \{ job: job\.name, queue: ROLLUPS_QUEUE \} \}\);\s+\},\s+\}\);/);
  });
});

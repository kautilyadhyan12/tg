// OpenAI's moderation check, asked about one photo (ROADMAP Stage 5 item 44e). Free to use, and OpenAI keeps nothing sent to
// it: its data table gives /v1/moderations no abuse-monitoring copy and no application state, and no training
// (developers.openai.com/api/docs/guides/your-data, read 2026-12-24). Only the photo leaves: no name, address or id.
import { PHOTO_REFUSED_AT, openAiModerationSchema } from "@app/shared";
import { z } from "zod";
import type { AppConfig } from "../../../config.js";
import type { RedisLike } from "../../../redis.js";
import type { PhotoAnswer, PhotoCheck } from "./check.js";

const MODEL = "omni-moderation-latest";
/** A photo took 0.6 to 0.9 s and 3.5 s at the longest of about 1,440 (2026-12-24). Two tries end inside the 15 s the phone
 *  waits for an answer. */
export const PHOTO_CHECK_TIMEOUT_MS = 6_000;
const TRIES = 2;
/** What no wait mends is told to Kd (Sentry) at most once an hour for each reason. */
const REPORT_SECONDS = 60 * 60;

export interface PhotoCheckDeps {
  redis: Pick<RedisLike, "setNx">;
  log: { warn: (data: object, message: string) => void; error: (data: object, message: string) => void };
  reportError: (err: Error) => void;
}

/** `again`: an outage, which a second try may find over. `busy`: it is asked too much, and asking again at once adds to it. `told`: nothing mends it by itself (a key OpenAI refuses, a model
 *  that has gone, an answer in a new shape). */
type Tried = { answer: "fine" | "refused" | "unreadable" } | { problem: string; kind: "again" | "busy" | "told" };

const errorSchema = z.object({ error: z.object({ code: z.string() }) });

async function ask(apiKey: string, photo: { bytes: Uint8Array; contentType: string }, fetchImpl: typeof fetch): Promise<Tried> {
  let response: Response;
  let raw: unknown;
  try {
    response = await fetchImpl("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: MODEL, input: [{ type: "image_url", image_url: { url: `data:${photo.contentType};base64,${Buffer.from(photo.bytes).toString("base64")}` } }] }),
      signal: AbortSignal.timeout(PHOTO_CHECK_TIMEOUT_MS),
    });
    raw = await response.json().catch(() => null);
  } catch {
    return { problem: "no answer", kind: "again" };
  }
  if (!response.ok) {
    const { status } = response;
    const code = errorSchema.safeParse(raw);
    // "image_parse_error" and "invalid_image_format", as it answered broken photos on 2026-12-24.
    if (status === 400 && code.success && code.data.error.code.includes("image")) return { answer: "unreadable" };
    return { problem: `HTTP ${String(status)}`, kind: status === 429 ? "busy" : status === 408 || status >= 500 ? "again" : "told" };
  }
  if (raw === null) return { problem: "no JSON", kind: "again" };
  const read = openAiModerationSchema.safeParse(raw);
  if (!read.success) return { problem: "an answer it cannot read", kind: "told" };
  return { answer: read.data.results[0].category_scores.sexual >= PHOTO_REFUSED_AT ? "refused" : "fine" };
}

export function createOpenAiPhotoCheck(apiKey: string, deps: PhotoCheckDeps, fetchImpl: typeof fetch = fetch): PhotoCheck {
  return {
    async check(photo, mayStill): Promise<PhotoAnswer> {
      for (let go = 1; ; go++) {
        if (!(await mayStill())) return "not_agreed";
        const tried = await ask(apiKey, photo, fetchImpl);
        if ("answer" in tried) return tried.answer;
        if (tried.kind === "again" && go < TRIES) continue;
        const found = { event: "photo_check.failed", reason: tried.problem };
        if (tried.kind !== "told") {
          deps.log.warn(found, "a member's photo could not be checked");
        } else {
          deps.log.error(found, "OpenAI refused to check a member's photo");
          // Redis down tells him anyway: once too often is better than never.
          if ((await deps.redis.setNx(`photo-check-refusal-reported:${tried.problem}`, REPORT_SECONDS, "1")) !== false) deps.reportError(new Error(`photo check refused: ${tried.problem}`));
        }
        return "unavailable";
      }
    },
  };
}

/** The check this server has. With no key it checks nothing, so no member's photo is shown. */
export function createPhotoCheck(config: Pick<AppConfig, "OPENAI_API_KEY">, deps: PhotoCheckDeps): PhotoCheck {
  if (config.OPENAI_API_KEY !== undefined) return createOpenAiPhotoCheck(config.OPENAI_API_KEY, deps);
  return {
    check: () => {
      deps.log.warn({ event: "photo_check.off" }, "no OPENAI_API_KEY: members' photos cannot be checked, so none is shown");
      return Promise.resolve("unavailable");
    },
  };
}

// The meal scanner's key and model, checked once a day by the worker (food hunt 2026-11-30, A1): the key
// that expired on 27 Nov 2026 answered every photo with "try again later" for three days and nobody was
// told. A refusal goes to Sentry, which emails Kd, before a member meets it; an outage is OpenAI's and
// mends by itself, so it is logged only; a server with no key (a laptop) says so in the log only.
import type { AppConfig } from "../../config.js";
import { checkScannerKey, type ScannerCheck } from "./vision.adapter.js";

export interface ScannerCheckDeps {
  config: Pick<AppConfig, "OPENAI_API_KEY" | "MEAL_VISION_MODEL">;
  fetchImpl: typeof fetch;
  log: {
    info: (data: object, message: string) => void;
    warn: (data: object, message: string) => void;
    error: (data: object, message: string) => void;
  };
  /** Sends the refusal to Sentry. Its message is the status alone: one cause, one Sentry issue. */
  reportError: (err: Error) => void;
}

export async function runScannerCheck(deps: ScannerCheckDeps): Promise<ScannerCheck> {
  const found = await checkScannerKey(deps.config, deps.fetchImpl);
  const model = deps.config.MEAL_VISION_MODEL;
  if (found.kind === "ok") {
    deps.log.info({ event: "nutrition.scanner_check", result: "ok", model }, "meal scanner key and model answered");
  } else if (found.kind === "off") {
    deps.log.warn({ event: "nutrition.scanner_off" }, "no OPENAI_API_KEY: photo scanning is off on this server");
  } else if (found.kind === "refused") {
    deps.log.error({ event: "nutrition.scanner_check", result: "refused", status: found.status, model }, "meal scanner key or model refused");
    deps.reportError(new Error(`meal scanner check: HTTP ${String(found.status)}`));
  } else {
    deps.log.warn({ event: "nutrition.scanner_check", result: "unavailable", reason: found.reason, model }, "meal scanner could not be checked");
  }
  return found;
}

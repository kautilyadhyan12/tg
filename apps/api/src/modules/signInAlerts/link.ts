// A new sign-in alert's link (Kd, 2026-12-06). Its own file, so the sign-in itself (auth/service.ts) reads nothing else.
import { createHmac } from "node:crypto";
import type { AppConfig } from "../../config.js";

/** The alert's link token: worked out from the alert and the server's secret, so a later try sends the same link while
 *  only its SHA-256 is stored. 64 hex characters. */
export function signInAlertToken(config: Pick<AppConfig, "JWT_SECRET">, alertId: string): string {
  return createHmac("sha256", config.JWT_SECRET).update(`sign-in-alert:${alertId}`).digest("hex");
}

/** The page the button opens; the token after "#" never reaches a server's log. */
export function signInAlertLink(config: Pick<AppConfig, "JWT_SECRET" | "WEB_ORIGIN">, alertId: string): string {
  return `${config.WEB_ORIGIN}/sign-in-alert#${signInAlertToken(config, alertId)}`;
}

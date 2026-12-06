// The device a new sign-in alert names: a browser as the owner alerts name it ("Chrome on Windows"), and the phone app
// as "KWAZO app", with its system where the request says it ("KWAZO app on Android"; "on iOS" where it says only that it
// is Apple's, as React Native's own requests do). Only these names are kept, never the User-Agent itself.
import { SIGN_IN_ALERT_WORDS, type SignInAlertClient } from "@app/shared";
import { browserName } from "../orgs/ownerAlerts/browser.js";

export function deviceName(client: SignInAlertClient, userAgent: string | null): string | null {
  if (client === "web") return browserName(userAgent);
  const ua = (userAgent ?? "").slice(0, 512);
  const system = /\biPhone\b/.test(ua)
    ? "iPhone"
    : /\biPad\b/.test(ua)
      ? "iPad"
      : /\b(?:iOS|CFNetwork|Darwin)\b/.test(ua)
        ? "iOS"
        : /\b(?:Android|okhttp)\b/i.test(ua)
          ? "Android"
          : null;
  return system === null ? SIGN_IN_ALERT_WORDS.phoneApp : `${SIGN_IN_ALERT_WORDS.phoneApp} on ${system}`;
}

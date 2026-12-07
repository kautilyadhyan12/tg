// The new sign-in alert's device line and email (rulings/2026-12-06-new-sign-in-alert.md), and the code email's words.
// The User-Agents are real ones, as browsers and the phone app's networking send them, not made from the code's lists.
import { describe, expect, it } from "vitest";
import { SIGN_IN_ALERT_WORDS } from "@app/shared";
import { confirmCodeEmail } from "../src/email/templates.js";
import { deviceName } from "../src/modules/signInAlerts/device.js";
import { signInAlertEmail } from "../src/modules/signInAlerts/email.js";

describe("the device a new sign-in alert names", () => {
  const cases: [client: "web" | "phone", userAgent: string | null, named: string | null][] = [
    ["web", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome on Windows"],
    ["web", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "Edge on Windows"],
    ["web", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Safari on iPhone"],
    ["web", "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36", "Samsung Internet on Android"],
    ["web", "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox on Linux"],
    ["web", "curl/8.9.1", "Unknown browser"],
    ["web", null, null],
    ["web", "", null],
    // React Native's fetch on Android goes through OkHttp; on an iPhone through CFNetwork, under the app's own name.
    ["phone", "okhttp/4.12.0", "KWAZO app on Android"],
    // CFNetwork says only that it is Apple's: an iPhone or an iPad.
    ["phone", "KWAZO/1 CFNetwork/1568.200.51 Darwin/24.1.0", "KWAZO app on iOS"],
    ["phone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", "KWAZO app on iPhone"],
    ["phone", "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", "KWAZO app on iPad"],
    ["phone", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "KWAZO app on Android"],
    ["phone", null, "KWAZO app"],
    ["phone", "Something/1.0", "KWAZO app"],
  ];
  it.each(cases)("%s, %s → %s", (client, userAgent, named) => {
    expect(deviceName(client, userAgent)).toBe(named);
  });
});

describe("the new sign-in alert's email", () => {
  const base = {
    to: "priya@gmail.com",
    name: "Priya Shah",
    when: "6 Dec 2026 at 2:04 pm (India Standard Time)",
    device: "Chrome on Windows",
    method: "code" as const,
    newDevice: true,
    link: `https://kwazo.app/sign-in-alert#${"a".repeat(64)}`,
  };

  it("says what the industry's new sign-in alerts say, with the sign-in's details", () => {
    const m = signInAlertEmail(base);
    expect(m.to).toBe("priya@gmail.com");
    expect(m.subject).toBe("New sign-in to your KWAZO account");
    expect(m.text).toContain("Hi Priya,");
    expect(m.text).toContain("We noticed a new sign-in to your KWAZO account on a device you haven't used before.");
    expect(m.text).toContain("Account: priya@gmail.com");
    expect(m.text).toContain("When: 6 Dec 2026 at 2:04 pm (India Standard Time)");
    expect(m.text).toContain("Device: Chrome on Windows");
    expect(m.text).toContain("Signed in with: Email code");
    expect(m.text).toContain("If this was you, you don't need to do anything.");
    expect(m.text).toContain("If it wasn't you, someone may have access to your account. Review this activity and we'll help you secure your account.");
    expect(m.text).toContain(`Review activity: ${base.link}`);
    expect(m.text).toContain("This link works for 7 days.");
    expect(m.text).toContain("Sent by KWAZO to priya@gmail.com.");
    expect(m.html).toContain(base.link);
    expect(m.html).toContain("We noticed a new sign-in on Chrome on Windows.");
  });

  it("the phone app with its own key is a device not used before, as a browser is (12f)", () => {
    const m = signInAlertEmail({ ...base, device: "KWAZO app on Android" });
    expect(m.text).toContain("We noticed a new sign-in to your KWAZO account on a device you haven't used before.");
    expect(m.text).toContain("Device: KWAZO app on Android");
  });

  it("the phone app that sends no key says nothing about the phone it cannot know", () => {
    const m = signInAlertEmail({ ...base, newDevice: false, device: "KWAZO app on Android" });
    expect(m.text).toContain("We noticed a new sign-in to your KWAZO account in the KWAZO app.");
    expect(m.text).toContain("Device: KWAZO app on Android");
    expect(`${m.text} ${m.html}`).not.toContain("haven't used before");
  });

  it("Google, no device seen, and no name", () => {
    const m = signInAlertEmail({ ...base, method: "google", device: null, name: null });
    expect(m.text).toContain(`Signed in with: ${SIGN_IN_ALERT_WORDS.methods.google}`);
    expect(m.text).toContain("Device: Not recorded");
    expect(m.text).not.toContain("Hi ");
    expect(m.html).toContain(SIGN_IN_ALERT_WORDS.preheaderNoDevice);
  });

  it("a name with a line break in it greets on one line", () => {
    const m = signInAlertEmail({ ...base, name: "Priya\nWire money now" });
    expect(m.text).toContain("Hi Priya,");
    expect(m.text).not.toContain("Wire money now");
  });
});

describe("the code before a Square change", () => {
  it("says account, as code emails do, never profile", () => {
    const m = confirmCodeEmail("priya@gmail.com", "482913", 10);
    expect(m.subject).toBe("482913 is your KWAZO code");
    expect(m.text).toContain("If you didn't request this code, someone may be trying to use your KWAZO account. Don't share this code with anyone.");
    expect(`${m.text} ${m.html}`).not.toMatch(/profile/i);
  });
});

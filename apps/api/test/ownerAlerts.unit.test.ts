// Owner alerts' two pure parts. The browser the email names, from real browsers' own User-Agent strings as they send
// them (Chrome, Edge, Safari, Firefox, Samsung Internet and Opera on their systems), and from what the list has never
// heard of: an in-app browser, a command-line tool, the phone app's HTTP client, nothing at all. And the email, whose
// names are typed by people and must not break its subject line or its page.
import { describe, expect, it } from "vitest";
import { OWNER_ALERT_WORDS } from "@app/shared";
import { browserName } from "../src/modules/orgs/ownerAlerts/browser.js";
import { ownerAlertEmail } from "../src/modules/orgs/ownerAlerts/email.js";
import { whenSpanText, whenText } from "../src/modules/orgs/ownerAlerts/send.js";

describe("the browser an owner alert names", () => {
  const cases: readonly [string, string | null][] = [
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome on Windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "Edge on Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", "Safari on Mac"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Safari on iPhone"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1", "Chrome on iPhone"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15", "Firefox on iPhone"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/131.0.2903.68 Version/18.0 Mobile/15E148 Safari/604.1", "Edge on iPhone"],
    ["Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1", "Safari on iPad"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox on Windows"],
    ["Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox on Linux"],
    ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "Chrome on Android"],
    ["Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36", "Samsung Internet on Android"],
    ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0", "Edge on Android"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "Opera on Windows"],
    ["Opera/9.80 (Windows NT 6.1) Presto/2.12.388 Version/12.16", "Opera on Windows"],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Chrome on ChromeOS"],
    // Not on the list: an in-app browser, a tool, the phone app's client, a bot.
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.40.98]", "Unknown browser on iPhone"],
    ["curl/8.4.0", "Unknown browser"],
    ["okhttp/4.12.0", "Unknown browser"],
    ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Unknown browser"],
    ["", null],
    ["   ", null],
  ];
  it.each(cases)("%s → %s", (userAgent, expected) => {
    expect(browserName(userAgent)).toBe(expected);
  });
  it("no header at all is not recorded", () => {
    expect(browserName(undefined)).toBeNull();
  });
});

describe("the owner alert email", () => {
  const base = {
    to: "ben@example.com",
    ownerName: "Ben Test",
    businessName: "Iron House",
    actorName: "Ana Test",
    isYou: false,
    line: "Disconnected Square",
    more: [],
    total: 1,
    when: "5 Dec 2026 at 2:04 pm (Central Standard Time)",
    browser: "Chrome on Windows",
    link: "http://localhost:5183/owner-alert#" + "a".repeat(64),
  };

  it("is a security alert: who, what, the business, when with its time zone, the browser, and Review activity", () => {
    const W = OWNER_ALERT_WORDS;
    const m = ownerAlertEmail(base);
    expect(m.subject).toBe("Security alert for Iron House");
    expect(m.html).toContain(W.heading);
    for (const said of [W.noticedOther("Iron House"), "Ana Test", "Disconnected Square", "5 Dec 2026 at 2:04 pm (Central Standard Time)", "Chrome on Windows", W.knownOther, W.askOther("Ana Test"), W.button, base.link]) {
      expect(m.text).toContain(said);
    }
    const mine = ownerAlertEmail({ ...base, isYou: true, browser: null });
    expect(mine.subject).toBe("Security alert for Iron House");
    for (const said of [W.noticedYou, W.knownYou, W.askYou, W.button, W.noBrowser]) expect(mine.text).toContain(said);
    expect(mine.text).not.toContain("Ana Test");
  });

  it("a summary says how many changes, lists the first ten under Changes and counts the rest, and has the one button", () => {
    const W = OWNER_ALERT_WORDS;
    const lines = Array.from({ length: 10 }, (_, i) => `Changed what Max Test can do (${String(i + 1)})`);
    const [line = "", ...more] = lines;
    const m = ownerAlertEmail({ ...base, line, more, total: 14, when: "5 Dec 2026 at 2:04 pm to 2:13 pm (Central Standard Time)" });
    expect(m.subject).toBe("Security alert for Iron House");
    for (const said of [W.noticedManyOther(14, "Iron House"), W.changes, ...lines, W.moreChanges(4), "5 Dec 2026 at 2:04 pm to 2:13 pm (Central Standard Time)", W.askOther("Ana Test"), W.button]) {
      expect(m.text).toContain(said);
    }
    expect(m.text).not.toContain(`${W.what}: `);
    // All of them listed: nothing more to count.
    const few = ownerAlertEmail({ ...base, line: "Removed Mia Test from the staff", more: ["Added Leo Test to the staff"], total: 2, isYou: true });
    expect(few.text).toContain(W.noticedManyYou(2));
    expect(few.text).not.toContain("more, all listed");
  });

  it("a summary's span is in the business's own time and clock, each date said where the two differ", () => {
    const from = new Date("2026-12-05T20:04:00Z");
    expect(whenSpanText(from, new Date("2026-12-05T20:13:00Z"), "America/Chicago", "12h")).toBe("5 Dec 2026 at 2:04 pm to 2:13 pm (Central Standard Time)");
    expect(whenSpanText(from, new Date("2026-12-05T20:13:00Z"), "Asia/Kolkata", "24h")).toBe("6 Dec 2026 at 1:34 to 1:43 (India Standard Time)");
    expect(whenSpanText(new Date("2026-12-06T05:58:00Z"), new Date("2026-12-06T06:04:00Z"), "America/Chicago", "12h")).toBe(
      "5 Dec 2026 at 11:58 pm to 6 Dec 2026 at 12:04 am (Central Standard Time)",
    );
    // A run inside one minute says its time once.
    expect(whenSpanText(from, new Date("2026-12-05T20:04:40Z"), "America/Chicago", "12h")).toBe("5 Dec 2026 at 2:04 pm (Central Standard Time)");
  });

  it("names the time zone of the time it gives, in the business's own clock", () => {
    const at = new Date("2026-12-05T11:45:00Z");
    expect(whenText(at, "America/Chicago", "12h")).toBe("5 Dec 2026 at 5:45 am (Central Standard Time)");
    expect(whenText(at, "Asia/Kolkata", "24h")).toBe("5 Dec 2026 at 17:15 (India Standard Time)");
    expect(whenText(at, "Europe/London", "12h")).toBe("5 Dec 2026 at 11:45 am (Greenwich Mean Time)");
  });

  it("a typed name never breaks the subject line or reaches the page as markup", () => {
    const m = ownerAlertEmail({ ...base, actorName: "Eve\r\nBcc: all@example.com <script>x</script>", businessName: "Gym\u2028Two" });
    expect(m.subject).not.toMatch(/[\r\n\u2028]/);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
  });
});

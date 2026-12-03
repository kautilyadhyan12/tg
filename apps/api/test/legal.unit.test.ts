// THE WORST THING THE PRIVACY POLICY COULD DO TO A REAL PERSON: tell them we do not share or keep
// something that we do (ROADMAP Stage 5 21b-i). So the policy's two lists are held to the code's own,
// from outside the policy: every setting of the server's (config.ts) is either the switch of a service
// the policy names, or said here to send nothing about a person; and every table the Day-14 purge keeps
// (privacy/tables.ts) is covered by a line of "How long we keep it". A new outside service or a new kept
// table fails here until the policy says so.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BACKUP_MOST_DAYS,
  KEPT_AFTER_DELETION,
  KWAZO_IS,
  LEGAL_FACTS,
  OPENAI_ABUSE_KEEP_DAYS,
  OUTSIDE_SERVICES,
  SERVER_LOG_MOST_MEGABYTES,
  WEBSITE_COOKIES,
  privacyPolicy,
  termsOfUse,
  washingtonHealthDataPolicy,
  type KeptAfterDeletionId,
  type LegalDocument,
  type OutsideServiceId,
  type WebsiteCookieId,
  GYM_CAN_SEE,
  GYM_NEVER_SEES,
  GYM_SEES_IF_YOU_ALLOW,
} from "@app/shared";
import { FIRST_NOTICE_DAYS, GONE_AFTER_MONTHS, LAST_NOTICE_DAYS } from "../src/modules/orgs/goneForGood/sweep.js";
import { USER_LINKED_NOT_PURGED_TABLES } from "../src/modules/privacy/tables.js";

const src = new URL("../src/", import.meta.url);
const configText = readFileSync(new URL("config.ts", src), "utf8");
const settings = [...(configText.match(/const envSchema = z\.object\(\{([\s\S]*?)\n\}\)/)?.[1] ?? "").matchAll(/^ {2}([A-Z][A-Z0-9_]*):/gm)].map(
  (m) => m[1] ?? "",
);

/** The settings that switch on an outside service the policy names. */
const SERVICE_SWITCHES: Record<string, OutsideServiceId> = {
  OPENAI_API_KEY: "openai",
  MEAL_VISION_MODEL: "openai",
  RESEND_API_KEY: "resend",
  EMAIL_FROM: "resend",
  INVITE_EMAIL_FROM: "resend",
  RESEND_WEBHOOK_SECRET: "resend",
  OPERATOR_EMAIL: "resend",
  CODE_EMAILS_PER_DAY: "resend",
  INVITE_EMAILS_PER_DAY: "resend",
  INVITES_PAUSED: "resend",
  FIREBASE_SERVICE_ACCOUNT_FILE: "firebase",
  GOOGLE_CLIENT_ID: "google_sign_in",
  GOOGLE_CLIENT_SECRET: "google_sign_in",
  GOOGLE_CALLBACK_URL: "google_sign_in",
  TURNSTILE_SITE_KEY: "cloudflare",
  TURNSTILE_SECRET_KEY: "cloudflare",
  MAP_SOURCE: "openfreemap",
  SENTRY_DSN: "sentry",
  SQUARE_ENV: "square",
  SQUARE_APPLICATION_ID: "square",
  SQUARE_APPLICATION_SECRET: "square",
  SQUARE_WEBHOOK_SIGNATURE_KEY: "square",
  SQUARE_WEBHOOK_URL: "square",
  PAYMENT_TOKENS_KEY: "square",
  PADDLE_ENV: "paddle_razorpay",
  PADDLE_API_KEY: "paddle_razorpay",
  PADDLE_CLIENT_TOKEN: "paddle_razorpay",
  PADDLE_WEBHOOK_SECRET: "paddle_razorpay",
  RAZORPAY_KEY_ID: "paddle_razorpay",
  RAZORPAY_KEY_SECRET: "paddle_razorpay",
  RAZORPAY_WEBHOOK_SECRET: "paddle_razorpay",
};

/** Settings that send nothing about a person to anyone outside, each with why. */
const SENDS_NOTHING_ABOUT_A_PERSON: Record<string, string> = {
  NODE_ENV: "the server's own",
  PORT: "the server's own",
  LOG_LEVEL: "the server's own",
  DATABASE_URL: "our own database (the host is named in the policy once chosen, 21a)",
  DATABASE_POOL_MAX: "the server's own",
  WEB_ORIGIN: "our own website",
  API_ORIGIN: "our own server",
  JWT_SECRET: "the server's own",
  ACCESS_TTL_MIN: "the server's own",
  REFRESH_TTL_DAYS: "the server's own",
  REDIS_URL: "our own store",
  LIVE_LINES: "the server's own",
  LIVE_PORT: "the server's own",
  INVITE_HMAC_SECRET: "the server's own",
  CHECKIN_PASS_SECRET: "the server's own",
  ADMIN_USER_ID: "the server's own (the policy says the owner sees account details)",
  JOIN_CODES: "the server's own",
  MEMBER_TAP: "the server's own",
  PHOTO_DIR: "our own disk",
  LIBRARY_MEDIA_DIR: "our own disk: the app's own exercise pictures and clips, nobody's data",
  SUPPORT_EMAIL: "our own address",
  REVIEW_EMAIL: "our own address, for Google's reviewers",
  REVIEW_CODE: "the code of our own address for Google's reviewers",
  POSTHOG_API_KEY: "nothing calls it: no event is sent (checked below)",
  POSTHOG_HOST: "nothing calls it: no event is sent (checked below)",
  ORS_API_KEY: "route planning: no screen asks the server for a route today (checked below; the policy adds OpenRouteService when one does)",
  PACKAGED_FOOD_UPDATES: "downloads Open Food Facts' public files; sends only our own contact address",
  OPEN_FOOD_FACTS_CONTACT: "our own contact address, in that download's request",
  MAP_PROTOMAPS_FILE: "our own copy of the map",
  MAP_PROTOMAPS_GLYPHS: "our own copy of the map's letters",
  HEIGHTS_DIR: "our own copy of the heights",
  HEIGHTS_COPERNICUS: "public height files, asked for by whole squares of the map, never with a person or a run",
  HEIGHTS_MAPZEN: "public height files, asked for by whole squares of the map, never with a person or a run",
  HEIGHTS_MOST_SQUARES_KEPT: "the server's own",
};

/** Where each table the purge keeps is said in "How long we keep it", every one named: a new kept table
 *  fails until somebody says which line covers it. */
const KEPT_TABLES: Record<string, KeptAfterDeletionId> = {
  users: "tombstone",
  consent_log: "consent",
  gym_waiver_signatures: "signed_papers",
  gym_waiver_desk_signatures: "signed_papers",
  gym_agreement_signatures: "signed_papers",
  gym_agreement_sign_links: "signed_papers",
  gym_card_agreements: "signed_papers",
  gym_posts: "business_content",
  gym_post_comments: "business_content",
  gym_events: "business_content",
  gym_challenges: "business_content",
  gym_meal_plans: "business_content",
  gym_meal_plan_audiences: "business_content",
  gym_run_plans: "business_content",
  gym_run_plan_audiences: "business_content",
  gym_page_photos: "business_content",
  gym_class_types: "business_content",
  gym_class_schedules: "business_content",
  gym_class_sessions: "business_content",
  gym_closures: "business_content",
  gym_price_raises: "business_content",
  gym_membership_word_links: "business_content",
  gym_trainers: "business_content",
  gym_trainer_time_off: "business_content",
  gym_waivers: "business_content",
  gym_agreements: "business_content",
  gym_referral_settings: "business_content",
  gym_group_messages: "business_content",
  gyms: "business_records",
  gym_members: "business_records",
  gym_staff: "business_records",
  gym_join_applications: "business_records",
  gym_attendance: "business_records",
  gym_attendance_removed: "business_records",
  gym_cheers: "business_records",
  gym_nudges: "business_records",
  gym_member_list_uploads: "business_records",
  gym_checkin_devices: "business_records",
  gym_class_bookings: "business_records",
  gym_leads: "business_records",
  gym_event_places: "business_records",
  gym_pt_appointments: "business_records",
  gym_staff_invites: "business_records",
  gym_staff_roles: "business_records",
  gym_co_owner_requests: "business_records",
  gym_owner_requests: "business_records",
  gym_member_notes: "business_records",
  gym_member_tags: "business_records",
  gym_member_entry_tags: "business_records",
  gym_member_payers: "business_records",
  gym_member_payments: "business_records",
  gym_member_bills: "business_records",
  gym_member_refunds: "business_records",
  gym_sales: "business_records",
  gym_sale_refunds: "business_records",
  gym_payment_connections: "business_records",
  gym_payment_connect_starts: "business_records",
  gym_square_terminals: "business_records",
  gym_member_cards: "business_records",
  gym_terminal_card_saves: "business_records",
  gym_terminal_payments: "business_records",
  gym_app_payments: "business_records",
  gym_app_cancels: "business_records",
  gym_desk_cancels: "business_records",
  gym_card_charges: "business_records",
  gym_square_refunds: "business_records",
  gym_square_disputes: "business_records",
  gym_autopay_pauses: "business_records",
  gym_referral_member_gifts: "business_records",
  gym_referral_kept_invites: "business_records",
  invoices: "money_records",
  subscriptions: "money_records",
  billing_checkouts: "money_records",
  billing_plan_changes: "money_records",
  audit_log: "change_log",
  org_daily_stats: "totals",
  leaderboard_snapshots: "totals",
  api_cost_events: "totals",
  usage_daily: "totals",
};

/** Kept tables that hold nothing about the person the policy speaks to, each with why (checked below). */
const NOT_ABOUT_THE_PERSON: Record<string, string> = {
  trace_samples: "nothing writes it",
  exercise_definitions: "who of our own team published an app exercise",
};

describe("the privacy policy against the code", () => {
  it("every setting of the server is a service the policy names, or sends nothing about a person", () => {
    expect(settings.length).toBeGreaterThan(40);
    const unsaid = settings.filter((k) => !Object.hasOwn(SERVICE_SWITCHES, k) && !Object.hasOwn(SENDS_NOTHING_ABOUT_A_PERSON, k));
    expect(unsaid).toEqual([]);
    // And the two lists here name only real settings, so neither can hide a renamed one.
    const gone = [...Object.keys(SERVICE_SWITCHES), ...Object.keys(SENDS_NOTHING_ABOUT_A_PERSON)].filter((k) => !settings.includes(k));
    expect(gone).toEqual([]);
  });

  it("every service the policy names is one the app really uses", () => {
    const switched = new Set(Object.values(SERVICE_SWITCHES));
    // The website's running pages call OpenStreetMap and LocationIQ from the browser, with no server setting.
    const fromTheBrowser = new Set<OutsideServiceId>(["openstreetmap"]);
    expect(OUTSIDE_SERVICES.map((s) => s.id).filter((id) => !switched.has(id) && !fromTheBrowser.has(id))).toEqual([]);
    const web = readFileSync(new URL("../../web/src/components/running/LocationAutocomplete.jsx", import.meta.url), "utf8");
    expect(web).toContain("nominatim.openstreetmap.org");
  });

  it("nothing sends PostHog an event, and nothing writes trace_samples", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const path = join(dir, f);
        return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
      });
    const paths = files(src.pathname.replace(/^\/([A-Za-z]:)/, "$1"));
    // analytics.ts makes the PostHog client; only app.ts builds it, and nothing calls its `capture`.
    const callers = paths.filter((f) => !f.endsWith("analytics.ts") && /\.capture\(/.test(readFileSync(f, "utf8")));
    expect(callers).toEqual([]);
    const importers = paths
      .filter((f) => /from "(?:\.\.?\/)+analytics\.js"/.test(readFileSync(f, "utf8")))
      .map((f) => f.split(/[\\/]src[\\/]/)[1]);
    expect(importers).toEqual(["app.ts"]);
    const all = paths.map((f) => readFileSync(f, "utf8"));
    expect(all.filter((t) => /INSERT INTO trace_samples|insert\(traceSamples\)/.test(t))).toEqual([]);
  });

  it("no screen of the phone or the website asks the server to plan a route, so OpenRouteService is sent nothing", () => {
    const callers = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const path = join(dir, f);
        if (statSync(path).isDirectory()) return f === "node_modules" ? [] : callers(path);
        return /\.(tsx?|jsx?)$/.test(f) && !f.includes(".test.") && readFileSync(path, "utf8").includes("geo/routes/generate") ? [path] : [];
      });
    const root = (rel: string) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
    expect([...callers(root("../../mobile/src/")), ...callers(root("../../web/src/"))]).toEqual([]);
  });

  it("Washington's page names every company that may receive consumer health data", () => {
    const washington = JSON.stringify(washingtonHealthDataPolicy());
    expect(OUTSIDE_SERVICES.filter((s) => s.healthData && !washington.includes(`${s.name}:`)).map((s) => s.name)).toEqual([]);
  });

  it("both pages name the company that hosts the server, and the policy names where it is (21a-i)", () => {
    expect(JSON.stringify(privacyPolicy())).toContain(
      "This service provider is Amazon Web Services (AWS), and KWAZO's servers and database are located in Sydney, Australia.",
    );
    expect(JSON.stringify(privacyPolicy())).toContain("including the United States, Australia and Japan.");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("Hosting Infrastructure Provider: Amazon Web Services (AWS), responsible");
  });

  it("the nightly backup goes where the policy says the server is, and the policy says how long a copy stays (21a-ii)", () => {
    const script = readFileSync(new URL("../../../infra/backup-selfhost.sh", import.meta.url), "utf8");
    const region = script.match(/^REGION="([a-z0-9-]+)"$/m)?.[1];
    const AWS_REGION_PLACES: Record<string, string> = { "ap-southeast-2": "Sydney, Australia" };
    expect(AWS_REGION_PLACES[region ?? ""]).toBe(LEGAL_FACTS.hosting?.place);
    // Lines that run, not words in a comment: the dump, the full read-back that refuses a cut copy, the upload.
    expect(script).toMatch(/^"\$\{C\[@\]\}" exec -T postgres sh -c 'pg_dump [^\n]*> "\$WORK\/db\.dump"\r?$/m);
    expect(script).toMatch(/^"\$\{C\[@\]\}" exec -T postgres pg_restore -f \/dev\/null < "\$WORK\/db\.dump"\r?$/m);
    expect(script).toMatch(/^"\$\{AWS\[@\]\}" s3 cp \/work\/db\.dump /m);
    // 14 days a copy and 14 an earlier version (the bucket's rule), each rounded up to a midnight by S3.
    expect(JSON.stringify(privacyPolicy())).toContain("Information deleted from KWAZO may therefore remain in these copies for up to 30 days.");
  });

  it("what a business sees, in the policy, matches the Join screen's lists one for one", () => {
    const members = JSON.stringify(privacyPolicy().sections.find((s) => s.id === "members"));
    // Each line of the Join screen, and the policy's own words for it (Kd's text).
    const SAID_AS: Record<string, string> = {
      "Your name and email address": "Your name and email address.",
      "Your workouts: dates, exercises, sets, reps, hold times and duration":
        "Workout information, including workout dates, exercises, sets, repetitions, hold times, and exercise duration.",
      "Your form scores and form faults": "Exercise form scores and identified form faults.",
      "Your streaks and challenges": "Training streaks and participation in challenges.",
      "Your meals and nutrition": "Meals and nutritional information.",
      "Your weight and body measurements": "Body weight and body measurements.",
      "Your running routes": "Your recorded running routes.",
      "Your heart rate": "Your heart rate from a heart rate monitor.",
    };
    const screen: string[] = [...GYM_CAN_SEE, ...GYM_SEES_IF_YOU_ALLOW, ...GYM_NEVER_SEES];
    expect(screen.filter((line) => !Object.hasOwn(SAID_AS, line))).toEqual([]);
    expect(Object.values(SAID_AS).filter((line) => !members.includes(line))).toEqual([]);
  });

  it("every table the purge keeps is covered by a line of How long we keep it", () => {
    const uncovered = USER_LINKED_NOT_PURGED_TABLES.filter(
      (t) => !Object.hasOwn(KEPT_TABLES, t) && !Object.hasOwn(NOT_ABOUT_THE_PERSON, t),
    );
    expect(uncovered).toEqual([]);
    const kept = new Set<string>(USER_LINKED_NOT_PURGED_TABLES);
    expect([...Object.keys(KEPT_TABLES), ...Object.keys(NOT_ABOUT_THE_PERSON)].filter((t) => !kept.has(t))).toEqual([]);
    // Every line of the policy's list is about a table that is really kept.
    const used = new Set<string>(Object.values(KEPT_TABLES));
    expect(KEPT_AFTER_DELETION.map((k) => k.id).filter((id) => !used.has(id))).toEqual([]);
  });

  it("the sign-in records are not on the kept list: they go with the account", () => {
    const kept = new Set<string>(USER_LINKED_NOT_PURGED_TABLES);
    expect(["refresh_tokens", "one_time_tokens"].filter((t) => kept.has(t))).toEqual([]);
  });

  // 40a, round one H4: the policy said KWAZO "does not read walks", while the phone looks at every workout's type to
  // find the runs. What the phone asks Google Health Connect for, read from its own manifest, is named in the policy.
  it("every kind of information the phone asks Google Health Connect for is named in the policy, as is what it passes over", () => {
    const manifest = readFileSync(new URL("../../mobile/modules/health-connect/android/src/main/AndroidManifest.xml", import.meta.url), "utf8");
    const asked = [...manifest.matchAll(/android\.permission\.health\.READ_([A-Z_]+)/g)].map((m) => m[1] ?? "");
    const SAID_AS: Record<string, string> = {
      EXERCISE: "the type of each workout",
      EXERCISE_ROUTES: "route",
      DISTANCE: "distance",
      HEART_RATE: "heart rate",
      ACTIVE_CALORIES_BURNED: "active calories",
    };
    const policy = JSON.stringify(privacyPolicy());
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.filter((kind) => !policy.includes(SAID_AS[kind] ?? `(no words for ${kind})`))).toEqual([]);
    expect(policy).toContain("passes over every one that is not a run without keeping or sending it");
    expect(policy).toContain("If its calories cannot be correct, they are calculated from its pace instead.");
    // 40a-ii: a route asked for on a run's page, of a run of any age, is read and sent too.
    expect(policy).toContain("On that run's page you can allow KWAZO to read routes in Google Health Connect, or ask your device for that run's route alone.");
    expect(policy).toContain("The route of any other run is read only when you press Show map on its page.");
  });

  it("the three documents never call KWAZO a health app, and say it is a fitness and nutrition app", () => {
    const text = (d: LegalDocument) => JSON.stringify(d);
    const docs = [privacyPolicy(), termsOfUse(), washingtonHealthDataPolicy()];
    expect(docs.filter((d) => /health app|medical app|health application/i.test(text(d)))).toEqual([]);
    // KWAZO first, then who owns it (Kd, 2026-11-08), in all three.
    for (const d of docs) expect(d.lead.join(" ")).toContain(KWAZO_IS);
  });
});

// 15b: what the rewrite added to the three documents, each held to the file that makes it true.
const repoText = (rel: string): string => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");
const sourceFiles = (rel: string, ext: RegExp): string[] => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const path = join(dir, f);
      if (statSync(path).isDirectory()) return f === "node_modules" ? [] : walk(path);
      return ext.test(f) && !f.includes(".test.") ? [path] : [];
    });
  return walk(new URL(`../../../${rel}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
};
/** The words of numbered clause `n` ("12.3"), from the paragraph or heading that starts with it to the next numbered one. */
const clauseText = (d: LegalDocument, n: string): string => {
  const numbered = (b: LegalDocument["sections"][number]["blocks"][number]): boolean =>
    (b.kind === "p" || b.kind === "h3") && /^\d+\.\d+\. /.test(b.text);
  for (const s of d.sections) {
    const at = s.blocks.findIndex((b) => (b.kind === "p" || b.kind === "h3") && b.text.startsWith(`${n}. `));
    if (at === -1) continue;
    const next = s.blocks.findIndex((b, i) => i > at && numbered(b));
    return JSON.stringify(s.blocks.slice(at, next === -1 ? undefined : next));
  }
  throw new Error(`no clause ${n} in ${d.title}`);
};

describe("what the rewrite added is the code's own (15b)", () => {
  it("the server's logs: every service of the test server keeps at most five files of 20 megabytes, the 100 the policy gives", () => {
    const compose = repoText("infra/docker-compose.selfhost.yml");
    const limit = /^x-logs: &logs\r?\n {2}logging:\r?\n {4}driver: local\r?\n {4}options:\r?\n {6}max-size: "(\d+)m"\r?\n {6}max-file: "(\d+)"/m.exec(compose);
    expect(Number(limit?.[1]) * Number(limit?.[2])).toBe(SERVER_LOG_MOST_MEGABYTES);
    expect(compose).toMatch(/^x-data: &data\r?\n {2}<<: \*logs\r?$/m);
    const services = (compose.split(/^services:\r?\n/m)[1] ?? "").split(/^volumes:/m)[0] ?? "";
    const blocks = services.split(/^ {2}(?=[a-z]+:\r?$)/m).filter((b) => b.trim() !== "");
    const named = blocks.map((b) => b.split(":")[0] ?? "");
    expect(blocks.filter((b) => !/^ {4}<<: \*(?:logs|data)\r?$/m.test(b)).map((b) => b.split(":")[0])).toEqual([]);
    // Every service of the base file runs on the test server with the limit: none is left out of the list above.
    const base = repoText("infra/docker-compose.yml").split(/^services:\r?\n/m)[1] ?? "";
    const baseNames = [...base.matchAll(/^ {2}([a-z]+):\r?$/gm)].map((m) => m[1] ?? "");
    expect(baseNames.length).toBeGreaterThan(3);
    expect(baseNames.filter((n) => !named.includes(n))).toEqual([]);
    expect(named).toEqual(expect.arrayContaining(["postgres", "redis"]));
    expect(clauseText(privacyPolicy(), "3.2")).toContain(`no more than its most recent ${String(SERVER_LOG_MOST_MEGABYTES)} megabytes of log entries`);
  });

  it("OpenAI: KWAZO asks it not to store a meal photo, and both pages say how long OpenAI may keep one", () => {
    const adapter = repoText("apps/api/src/modules/nutrition/vision.adapter.ts");
    expect(adapter).toMatch(/^\s+store: false,\r?$/m);
    expect(adapter).toMatch(new RegExp(`abuse-monitoring\\s+\\*\\s+copy \\(up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days\\)`));
    const said = `up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days to monitor for abuse and does not use`;
    expect(clauseText(privacyPolicy(), "3.8")).toContain(said);
    expect(JSON.stringify(washingtonHealthDataPolicy().sections.find((s) => s.id === "shared"))).toContain(said);
  });

  it("an inactive business: the Privacy Policy gives the sweep's own months and notices", () => {
    const said = clauseText(privacyPolicy(), "8.4");
    expect(said).toContain(`for ${String(GONE_AFTER_MONTHS)} consecutive months`);
    expect(said).toContain(`at least ${String(FIRST_NOTICE_DAYS)} days, and again at least ${String(LAST_NOTICE_DAYS)} days, before the deletion date`);
    expect(said).toContain("if KWAZO holds no verified email address for any of them, no deletion takes place");
  });

  it("Washington's page gives the backups' own longest stay", () => {
    expect(clauseText(washingtonHealthDataPolicy(), "5.3")).toContain(`removed from backup copies within ${String(BACKUP_MOST_DAYS)} days`);
  });

  it("every cookie the server sets is one the policy names for what it does, and the website writes none of its own", () => {
    const COOKIE_IS: Record<string, WebsiteCookieId> = {
      ACCESS_COOKIE: "sign_in",
      REFRESH_COOKIE: "sign_in",
      OAUTH_STATE_COOKIE: "sign_in_guard",
      DOOR_COOKIE: "sign_in_guard",
      CHECKIN_DEVICE_COOKIE: "checkin_device",
      TRIAL_DEVICE_COOKIE: "trial_device",
    };
    const api = sourceFiles("apps/api/src", /\.ts$/).map((f) => readFileSync(f, "utf8"));
    const set = new Set(api.flatMap((t) => [...t.matchAll(/\.setCookie\(\s*([A-Za-z_]+)/g)].map((m) => m[1] ?? "")));
    expect([...set].filter((n) => !Object.hasOwn(COOKIE_IS, n))).toEqual([]);
    expect(Object.keys(COOKIE_IS).filter((n) => !set.has(n))).toEqual([]);
    expect(api.filter((t) => /header\(\s*["']set-cookie["']/i.test(t))).toEqual([]);
    expect(WEBSITE_COOKIES.map((c) => c.id).filter((id) => !Object.values(COOKIE_IS).includes(id))).toEqual([]);
    const web = sourceFiles("apps/web/src", /\.jsx?$/).filter((f) => /document\.cookie\s*=/.test(readFileSync(f, "utf8")));
    expect(web).toEqual([]);
    const said = clauseText(privacyPolicy(), "14.4");
    for (const c of WEBSITE_COOKIES) expect(said).toContain(c.what);
    expect(said).toContain("a workout you are building or doing, changes waiting to reach our servers");
  });

  it("the administrator's day counts: the policy names each kind the admin page counts, and the page reads only who, which kind and when", () => {
    const saved = /function savedBetween[\s\S]*?\r?\n}\r?\n/.exec(repoText("apps/api/src/modules/admin/repo.ts"))?.[0] ?? "";
    const tables = [...saved.matchAll(/ FROM ([a-z_]+) [a-z]+\r?$/gm)].map((m) => m[1] ?? "");
    expect([...tables].sort()).toEqual(["body_measurements", "meal_logs", "member_label_foods", "runs", "workouts"]);
    const columns = new Set([...saved.matchAll(/SELECT (.*?) FROM/g)].flatMap((m) => [...(m[1] ?? "").matchAll(/\b[a-z]+\.([a-z_]+)/g)].map((c) => c[1])));
    expect([...columns].sort()).toEqual(["created_at", "origin", "user_id"]);
    const WORDS: Record<string, string> = {
      meal_logs: "meals",
      member_label_foods: "food labels",
      runs: "runs",
      workouts: "workouts",
      body_measurements: "body measurements",
    };
    const said = clauseText(privacyPolicy(), "8.5");
    for (const t of tables) expect(said, t).toContain(WORDS[t] ?? `(no words for ${t})`);
    expect(said).toContain("saved each day, without their contents");
  });

  it("members under 18: a business keeps their records and a parent or guardian signs their agreement, as the policy says", () => {
    const service = repoText("apps/api/src/modules/orgs/agreement/service.ts");
    expect(service).toMatch(/body\.signer === "person" && minor === true\) throw/);
    expect(clauseText(privacyPolicy(), "12.3")).toContain("an agreement signed by their parent or guardian");
    expect(clauseText(privacyPolicy(), "12.2")).toContain("through the Application");
  });

  it("a yes to the health question plans no calorie deficit, and until a professional's clearance run plans, goals and challenges wait, as 3.4 says", () => {
    expect(repoText("apps/api/src/modules/plan/maths.ts")).toMatch(/if \(input\.health\?\.hasCondition\) reasons\.push\("health_answer"\);/);
    expect(repoText("apps/api/src/modules/geo/service.ts")).toMatch(/if \(safeMode\) return \{[^}]*plan: \{ kind: "none", why: "safe_mode" \}/);
    expect(repoText("apps/api/src/modules/goals/measure.ts")).toMatch(/if \(rules\.safeMode && \(family === "energy" \|\| family === "strength"\)\) return \{ code: "safe_mode" \}/);
    expect(repoText("apps/api/src/modules/gamification/challenges.ts")).toMatch(/held: held \? \{ code: "safe_mode" \} : null/);
    expect(clauseText(privacyPolicy(), "3.4")).toContain("it does not plan a calorie deficit for you, and, until you tell us that a qualified professional has cleared you, it pauses run plans and training goals and challenges");
  });

  it("the daily minutes in the app limit nothing: only the admin page, the download and the deletion read them, as 3.17 says", () => {
    const readers = sourceFiles("apps/api/src", /\.ts$/)
      .filter((f) => /app_minutes|appMinutes/.test(readFileSync(f, "utf8")))
      .map((f) => f.split(/[\\/]src[\\/]/)[1]?.replace(/\\/g, "/"))
      .sort();
    expect(readers).toEqual([
      "app.ts",
      "db/schema/metering.ts",
      "modules/admin/repo.ts",
      "modules/admin/routes.ts",
      "modules/appMinutes/repo.ts",
      "modules/appMinutes/routes.ts",
      "modules/privacy/exportRepo.ts",
      "modules/privacy/repo.ts",
      "modules/privacy/tables.ts",
    ]);
    expect(clauseText(privacyPolicy(), "3.17")).toContain("The number of minutes is used to understand how the Application is used and to administer the Services.");
  });

  it("a sign-in code is used once and expires, as the policy's security section says", () => {
    expect(repoText("apps/api/src/modules/auth/repo.ts")).toMatch(
      /UPDATE sign_in_codes SET used_at = now\(\)\r?\n\s+WHERE id = \$\{id\} AND used_at IS NULL AND expires_at > now\(\)/,
    );
    expect(clauseText(privacyPolicy(), "13.1")).toContain("sign-in codes expire shortly after they are sent, can be used only once");
  });
});

describe("the three documents' clauses run in order, and every reference names a clause that exists (15b)", () => {
  type Numbered = { defined: Set<string>; heads: string[] };
  const numbered = (d: LegalDocument): Numbered => {
    const defined = new Set<string>();
    const heads: string[] = [];
    for (const s of d.sections) {
      const head = /^(\d+)\. /.exec(s.heading)?.[1];
      if (head === undefined) continue;
      defined.add(head);
      heads.push(head);
      const clauses = s.blocks
        .flatMap((b) => (b.kind === "p" || b.kind === "h3" ? [/^(\d+\.\d+(?:\.\d+)?)\. /.exec(b.text)?.[1]] : []))
        .filter((n): n is string => n !== undefined);
      expect(clauses, `${d.title} section ${head}`).toEqual(clauses.map((_, i) => `${head}.${String(i + 1)}`));
      for (const c of clauses) defined.add(c);
    }
    return { defined, heads };
  };
  const words = (d: LegalDocument): string =>
    [
      ...d.lead,
      ...d.sections.flatMap((s) => [
        s.heading,
        ...s.blocks.flatMap((b) =>
          b.kind === "list" ? [...b.items] : b.kind === "table" ? b.rows.flat() : b.kind === "links" ? b.items.map((i) => i.label) : [b.text],
        ),
      ]),
    ].join("\n");
  const docs = { "Privacy Policy": privacyPolicy(), "Terms of Use": termsOfUse(), "Washington": washingtonHealthDataPolicy() };
  const index = Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, numbered(d)])) as Record<keyof typeof docs, Numbered>;

  it("sections run 1, 2, 3 … and each section's clauses run N.1, N.2 …", () => {
    for (const { heads } of Object.values(index)) expect(heads).toEqual(heads.map((_, i) => String(i + 1)));
  });

  it("each 'Section x.y' points to a clause of the document it names", () => {
    const missing: string[] = [];
    for (const [name, d] of Object.entries(docs) as [keyof typeof docs, LegalDocument][]) {
      for (const m of words(d).matchAll(/Sections? (\d+(?:\.\d+)?(?:(?:,| and|, and) \d+(?:\.\d+)?)*)(?: of the (?:KWAZO )?(Privacy Policy|Terms of Use))?/g)) {
        const target = m[2] === undefined ? index[name] : index[m[2] as "Privacy Policy" | "Terms of Use"];
        for (const n of (m[1] ?? "").split(/,? and |, /)) if (!target.defined.has(n)) missing.push(`${name}: ${m[0]} (${n})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("none promises an audit, a certificate or insurance KWAZO does not have", () => {
    for (const d of Object.values(docs)) expect(JSON.stringify(d)).not.toMatch(/SOC ?2|ISO ?27001|ISO\/IEC|independent (third[- ]party )?audit|certified|insur|uptime of|99\.\d/i);
  });
});

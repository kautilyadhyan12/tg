// THE WORST THING THE PRIVACY POLICY COULD DO TO A REAL PERSON: tell them we do not share or keep
// something that we do (ROADMAP Stage 5 21b-i). So the policy's two lists are held to the code's own,
// from outside the policy: every setting of the server's (config.ts) is either the switch of a service
// the policy names, or said here to send nothing about a person; and every table the Day-14 purge keeps
// (privacy/tables.ts) is covered by a line of "How long we keep it". A new outside service or a new kept
// table fails here until the policy says so.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AI_PHOTOS_WORDS,
  BACKUP_MOST_DAYS,
  KEPT_AFTER_DELETION,
  KWAZO_IS,
  LEGAL_FACTS,
  LEGAL_UPDATED_ON,
  OPENAI_ABUSE_KEEP_DAYS,
  OUTSIDE_SERVICES,
  SERVER_LOG_MOST_MEGABYTES,
  WEBSITE_COOKIES,
  privacyPolicy,
  setQualitySchema,
  termsOfUse,
  washingtonHealthDataPolicy,
  type KeptAfterDeletionId,
  type LegalDocument,
  type OutsideServiceId,
  type WebsiteCookieId,
  GYM_CAN_SEE,
  GYM_NEVER_SEES,
  GYM_SEES_IF_YOU_ALLOW,
  adminBusinessesResponseSchema,
  adminCloseResponseSchema,
  adminLooksResponseSchema,
  adminOpenResponseSchema,
  adminChangesResponseSchema,
  adminCodeResponseSchema,
  adminCodesResponseSchema,
  adminDayResponseSchema,
  adminMakeCodesResponseSchema,
  adminPeopleResponseSchema,
  adminPersonDaysResponseSchema,
  adminSecondTrialResponseSchema,
  adminTrialDayResponseSchema,
  WEIGH_IN_KG_LEAST,
  WEIGH_IN_KG_MOST,
  WEIGH_INS_BACK_DAYS,
  APP_GYM_KINDS,
  WEBSITE_REPORT_KEEP_DAYS,
} from "@app/shared";
import { z } from "zod";
import { FIRST_NOTICE_DAYS, GONE_AFTER_MONTHS, LAST_NOTICE_DAYS } from "../src/modules/orgs/goneForGood/sweep.js";
import { USER_LINKED_NOT_PURGED_TABLES } from "../src/modules/privacy/tables.js";

const src = new URL("../src/", import.meta.url);

/** How the Privacy Policy names each gym kind KWAZO brings in from Google Health Connect (40d). */
const GYM_KIND_SAID_AS: Record<string, string> = {
  Workout: "workouts saved without a type",
  "Indoor cycling": "an exercise bike",
  "Boot camp": "boot camp",
  Calisthenics: "calisthenics",
  Elliptical: "an elliptical",
  "Exercise class": "exercise classes",
  HIIT: "high-intensity interval training",
  Pilates: "Pilates",
  "Rowing machine": "a rowing machine",
  "Stair climber": "a stair climber",
  "Strength training": "strength training",
  Stretching: "stretching",
  Weightlifting: "weightlifting",
  Yoga: "yoga",
};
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
  APNS_KEY_FILE: "apple_push",
  APNS_KEY_ID: "apple_push",
  APNS_TEAM_ID: "apple_push",
  APNS_TOPIC: "apple_push",
  GOOGLE_CLIENT_ID: "google_sign_in",
  GOOGLE_CLIENT_SECRET: "google_sign_in",
  GOOGLE_CALLBACK_URL: "google_sign_in",
  APPLE_SIGN_IN_CLIENT_ID: "apple_sign_in",
  APPLE_SIGN_IN_KEY_FILE: "apple_sign_in",
  APPLE_SIGN_IN_KEY_ID: "apple_sign_in",
  APPLE_SIGN_IN_TEAM_ID: "apple_sign_in",
  APPLE_SIGN_IN_TOKENS_KEY: "apple_sign_in",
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
  REVENUECAT_SECRET_KEY: "revenuecat",
  REVENUECAT_WEBHOOK_SECRET: "revenuecat",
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
  PAGES_ORIGIN: "our own address: the business websites', which show only what each business publishes",
  WEBSITE_PAGE_FILE: "our own disk: the built page a business's website is written into",
  LIBRARY_MEDIA_DIR: "our own disk: the app's own exercise pictures and clips, nobody's data",
  SUPPORT_EMAIL: "our own address",
  REVIEW_EMAIL: "our own address, for Google's reviewers",
  REVIEW_CODE: "the code of our own address for Google's reviewers",
  APPLE_REVIEW_SIGN_INS: "our own addresses and their codes, for Apple's reviewers",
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
  blocked_sign_ins: "blocked_sign_in",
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
  gym_page_coaches: "business_content",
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
  gym_ready_made_messages: "business_content",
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
  gym_staff_hours: "staff_hours",
  gym_staff_hours_approvals: "staff_hours",
  gym_staff_hours_changes: "staff_hours",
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
  scan_packs: "money_records",
  billing_checkouts: "money_records",
  billing_plan_changes: "money_records",
  audit_log: "change_log",
  gym_business_agreements: "change_log",
  owner_alerts: "security_emails",
  owner_alert_emails: "security_emails",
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
    expect(OUTSIDE_SERVICES.map((s) => s.id).filter((id) => !switched.has(id))).toEqual([]);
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

  it("the policy keeps a website's reports as long as the nightly purge does, and does not say the address goes unseen (Q6 round one, H2)", () => {
    const policy = JSON.stringify(privacyPolicy());
    expect(policy).toContain(`deletes it ${String(WEBSITE_REPORT_KEEP_DAYS)} days after it is sent`);
    expect(policy).toContain("their IP address is still recorded in server logs");
    expect(policy).not.toContain("keeps no address");
    expect(policy).toContain("on business enquiry forms, and on Report this page");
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
      "Your name and email address, and your photo if you add one": "Your name and email address, and your own photo, if you add one.",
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

  it("says who sees a person's own photo, that nobody under 18 adds one, and when it goes (44d)", () => {
    const policy = JSON.stringify(privacyPolicy());
    for (const line of [
      "Your own photo, if you add one.",
      "to the members and staff of each participating business you belong to, and to nobody else.",
      "It stops being shown at a business when you leave that business",
      "you cannot add a photo of yourself, or photos to the posts on a business's page;",
      "the photographs on the posts you published as a member are deleted too, and so is a post that was only photographs or was still waiting for the staff.",
      "Of a photo that has been removed KWAZO keeps, until your account is deleted, only the random number it was sent with",
    ])
      expect(policy).toContain(line);
  });

  it("Washington's page names every line of the Join screen that is consumer health data, as shared or shared with permission", () => {
    // Null: the name and email address are not consumer health data.
    const WASHINGTON_SAYS: Record<string, readonly string[] | null> = {
      "Your name and email address, and your photo if you add one": null,
      "Your workouts: dates, exercises, sets, reps, hold times and duration": ["Workout information."],
      "Your form scores and form faults": ["Exercise form scores."],
      "Your streaks and challenges": ["Training streaks and participation in challenges."],
      "Your meals and nutrition": ["Meals and nutritional information."],
      "Your weight and body measurements": ["Body weight.", "Body measurements."],
    };
    const lists = washingtonHealthDataPolicy()
      .sections.flatMap((s) => s.blocks)
      .flatMap((b) => (b.kind === "list" ? [b.items] : []));
    const shared = lists.find((items) => items.includes("Workout information.")) ?? [];
    const withPermission = lists.find((items) => items.includes("Meals and nutritional information.")) ?? [];
    expect([...GYM_CAN_SEE, ...GYM_SEES_IF_YOU_ALLOW].filter((line) => !Object.hasOwn(WASHINGTON_SAYS, line))).toEqual([]);
    expect(GYM_CAN_SEE.flatMap((line) => WASHINGTON_SAYS[line] ?? []).filter((w) => !shared.includes(w))).toEqual([]);
    expect(GYM_SEES_IF_YOU_ALLOW.flatMap((line) => WASHINGTON_SAYS[line] ?? []).filter((w) => !withPermission.includes(w))).toEqual([]);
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
      STEPS: "the total number of steps for each of the last 30 days",
      WEIGHT: "the weighings that other apps, such as your smart scale's app, have saved there in the last 30 days",
    };
    const policy = JSON.stringify(privacyPolicy());
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.filter((kind) => !policy.includes(SAID_AS[kind] ?? `(no words for ${kind})`))).toEqual([]);
    expect(policy).toContain("passes over every one that is neither a run nor a gym workout without keeping or sending it");
    expect(policy).toContain("If its calories cannot be correct, they are calculated from its pace instead.");
    // 40f: a deleted run's times are kept so that no app's copy of it comes back; what a scale's app saved, once changed by hand.
    expect(policy).toContain("If you delete a run, whether you recorded it in KWAZO or it came from another app, KWAZO keeps its start and end time until you delete your account");
    expect(policy).toContain("if you change one, KWAZO also keeps the time and weight the app saved, for the same reason");
    // 40a-ii: a route asked for on a run's page, of a run of any age, is read and sent too.
    expect(policy).toContain("On that run's page you can allow KWAZO to read routes in Google Health Connect, or ask your device for that run's route alone.");
    expect(policy).toContain("The route of any other run is read only when you press Show map on its page.");
    // 40b: steps are read as each day's total, sent and kept for each day; one Set up and one Disconnect for runs and
    // steps, in each of the three places it is pressed.
    expect(policy).toContain("KWAZO reads only these daily totals, never the individual step records, and only while the Application is open.");
    expect(policy).toContain("Each day's total is sent to KWAZO and kept with your account, one value for each day");
    expect(policy).toContain("with Disconnect on the Running page, in Runs from a watch or in the Steps box, or in Settings");
    // 40c: weighings kept with the body measurements, with their app; a removed one's time and weight kept so it stays out;
    // one Disconnect for all three.
    expect(policy).toContain("Each weighing is sent to KWAZO and kept with your body measurements in the same way as a weight you record yourself");
    expect(policy).toContain(`A weighing is not kept if its weight is under ${String(WEIGH_IN_KG_LEAST)} kg or over ${String(WEIGH_IN_KG_MOST)} kg`);
    expect(policy).toContain(`have saved there in the last ${String(WEIGH_INS_BACK_DAYS)} days`);
    expect(policy).toContain("If you remove a weighing that came from another app, KWAZO keeps its time and weight until you delete your account");
    expect(policy).toContain("Disconnect stops KWAZO from reading your runs, your gym workouts, your steps, and your weight.");
    // 40d: gym workouts kept with their app, a deleted one's times kept so it stays out, and what each kind is.
    expect(policy).toContain("Each gym workout is sent to KWAZO and kept with your account");
    expect(policy).toContain("If you delete a gym workout that came from another app, KWAZO keeps its start and end time until you delete your account");
    expect(policy).toContain("it keeps your training streak, as a gym visit does; it earns no experience points of its own");
    for (const name of Object.values(APP_GYM_KINDS)) {
      const said = GYM_KIND_SAID_AS[name];
      expect(said === undefined ? `(no words for ${name})` : policy.includes(said) ? said : `missing: ${said}`, name).toBe(said);
    }
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("Gym workouts brought in from Google Health Connect");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("The total number of steps for each day read from Google Health Connect");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("the weighings brought in from it");
  });

  // 41f-i and 41f-ii: what the iPhone asks Apple Health for, read from its own code, is named in the policy, with what an
  // iPhone does otherwise: Apple never says what was allowed, and Disconnect cannot take Apple's permission back.
  it("every kind of information the iPhone asks Apple Health for is named in the policy, and what it never reads or writes", () => {
    const swift = readFileSync(new URL("../../mobile/modules/apple-health/ios/AppleHealthReads.swift", import.meta.url), "utf8");
    // Every set Apple's box is asked about, and that they are all of what Set up asks for.
    const sets = [...swift.matchAll(/static let (\w+): Set<HKObjectType> = \[([^\]]*)\]/g)];
    expect(sets.map((m) => m[1])).toEqual(["workouts", "steps", "weight"]);
    expect(swift).toContain("static let all = workouts.union(steps).union(weight)");
    const asked = sets.flatMap((m) => (m[2] ?? "").split(",").map((entry) => entry.trim()).filter((entry) => entry !== ""));
    const SAID_AS: Record<string, string> = {
      "HKObjectType.workoutType()": "the runs and gym workouts that other apps, such as your watch's app, have saved there in the last 30 days",
      "HKSeriesType.workoutRoute()": "route",
      "HKQuantityType(.heartRate)": "heart rate",
      "HKQuantityType(.distanceWalkingRunning)": "distance",
      "HKQuantityType(.activeEnergyBurned)": "active calories",
      "HKQuantityType(.stepCount)": "the total number of steps for each of the last 30 days",
      "HKQuantityType(.bodyMass)": "the weighings saved in Apple Health in the last 30 days",
    };
    const policy = JSON.stringify(privacyPolicy());
    expect(asked).toEqual(Object.keys(SAID_AS));
    // Only the Apple Health paragraphs, up to the next heading: "distance" or "route" said elsewhere never stands in (round
    // one's tests that stay green).
    const from = policy.indexOf("If you set up Apple Health on an iPhone");
    const apple = policy.slice(from, policy.indexOf("3.13.", from));
    expect(from).toBeGreaterThan(-1);
    expect(apple.length).toBeGreaterThan(500);
    expect(asked.filter((kind) => !apple.includes(SAID_AS[kind] ?? `(no words for ${kind})`))).toEqual([]);
    expect(swift).not.toMatch(/sleepAnalysis|heartRateVariability/);
    expect(policy).toContain("Apple does not tell apps which kinds you allowed");
    expect(policy).toContain("KWAZO does not read sleep or any other kind of information from Apple Health, and writes nothing to it.");
    // 41f-ii: the steps as Apple Health adds them up, and a weighing typed in the Health app sent by Apple Health's name.
    expect(apple).toContain("counting a step recorded by more than one only once");
    expect(apple).toContain("A weighing you entered yourself in Apple Health is sent with the name Apple Health.");
    expect(apple).toContain("Your iPhone asks your permission for Steps and for Weight separately.");
    expect(apple).toContain("used only to show and calculate your runs, your gym workouts, your steps, and your weight");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("The total number of steps for each day read from Google Health Connect or Apple Health.");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("if you set up Google Health Connect or Apple Health, the weighings brought in from it");
    expect(policy).toContain("never with the name you gave your device or its identifier");
    expect(policy).toContain("it is not used for advertising or marketing, it is not stored in iCloud");
    expect(policy).toContain("an iPhone app cannot take back the permission you gave it, so to also remove KWAZO's access, turn it off in Apple Health");
    expect(policy).toContain("setting up Google Health Connect or Apple Health");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("Runs and gym workouts brought in from Apple Health");
    expect(JSON.stringify(washingtonHealthDataPolicy())).toContain("Apple Health: if you set it up on an iPhone");
  });

  it("a card the phone hands Instagram, with KWAZO's identifier at Meta, is named in both policies (39d, round one H1)", () => {
    const manifest = readFileSync(new URL("../../mobile/modules/instagram-story/android/src/main/AndroidManifest.xml", import.meta.url), "utf8");
    const story = readFileSync(new URL("../../mobile/modules/instagram-story/android/src/main/java/expo/modules/instagramstory/InstagramStoryModule.kt", import.meta.url), "utf8");
    // What the phone does: the card goes to Instagram, and the app's own identifier goes with it.
    expect(manifest).toContain('<package android:name="com.instagram.android" />');
    expect(story).toContain('putExtra("source_application"');
    // To Instagram alone: the story's intent names its package, so no other app answering to the same name is handed the
    // card (39d's re-check, T1b); and no other intent is made in the module.
    expect(story).toContain("Intent(ADD_TO_STORY).setPackage(INSTAGRAM)");
    expect(story.match(/\bIntent\(/g)).toHaveLength(1);
    const files = readFileSync(new URL("../../mobile/modules/instagram-story/android/src/main/java/expo/modules/instagramstory/StoryFiles.kt", import.meta.url), "utf8");
    expect(files).toContain('const val INSTAGRAM = "com.instagram.android"');
    // And to the real one: an app that only took the name is not Instagram (39e, the security pass's L3).
    expect(story).toContain("isInstagram(ctx.packageManager) && ctx.packageManager.resolveActivity(intent, 0) != null");
    expect(story).toContain("apps.hasSigningCertificate(INSTAGRAM, first, PackageManager.CERT_INPUT_SHA256)");
    const privacy = JSON.stringify(privacyPolicy());
    const washington = JSON.stringify(washingtonHealthDataPolicy());
    for (const words of ["Add to Instagram story", "KWAZO's application identifier at Meta", "which tells Instagram that the card came from KWAZO"]) {
      expect(privacy).toContain(words);
      expect(washington).toContain(words);
    }
    expect(privacy).toContain("KWAZO does not send the card, or the photo you put on it, to its servers.");
    expect(washington).toContain("goes from your device only to the application or person you choose; KWAZO does not send it.");
  });

  it("where a card waits on the phone, and on an iPhone's clipboard, is said in both policies as the phone does it (39e)", () => {
    const phone = (rel: string) => readFileSync(new URL(`../../mobile/${rel}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const files = phone("src/screens/share/shareFiles.ts");
    // Two at most: a new press keeps the newest of the older ones, and nothing stays once nobody is signed in.
    expect(files).toContain("for (const one of all) if (one !== kept) letGo(one);");
    expect(files).toContain('empty(["share", ...PHOTO_FOLDERS]);');
    expect(phone("src/App.tsx")).toMatch(/if \(state\.kind !== "out"\) return;[\s\S]{0,300}forgetShares\(\);/);
    // The app's own copy of the photo goes as the page closes, or as the app starts where it was closed with the page open.
    expect(phone("src/App.tsx")).toContain("forgetPhotoCopies();");
    expect(phone("src/screens/share/SharePage.tsx")).toContain("for (const copy of copies) picture.forget(copy);");
    // An iPhone's clipboard: this device alone, five minutes at most, and off it when the person is back.
    const handOff = phone("modules/instagram-story/ios/StoryHandOff.swift");
    expect(handOff).toContain("let STORY_SECONDS: TimeInterval = 300");
    expect(handOff).not.toContain("localOnly: false");
    expect(phone("modules/instagram-story/ios/InstagramStoryModule.swift")).toMatch(/OnAppEntersForeground \{\n\s+self\.takeOff\(\)/);
    for (const page of [JSON.stringify(privacyPolicy()), JSON.stringify(washingtonHealthDataPolicy())]) {
      expect(page).toContain("On an iPhone, Instagram takes the card from your device's clipboard, where it stays on that device only, until you return to KWAZO and for no longer than five minutes.");
      expect(page).toContain("Your last two cards stay in the Application's temporary storage on your device until you make newer ones, sign out, or delete your account");
    }
    expect(JSON.stringify(privacyPolicy())).toContain("the Application's copy of the photo is removed when you close the card");
  });

  it("the three documents never call KWAZO a health app, and say it is a fitness and nutrition app", () => {
    const text = (d: LegalDocument) => JSON.stringify(d);
    const docs = [privacyPolicy(), termsOfUse(), washingtonHealthDataPolicy()];
    expect(docs.filter((d) => /health app|medical app|health application/i.test(text(d)))).toEqual([]);
    // Each opens with KWAZO, a fitness and nutrition application; who provides it is said further down (Kd, 2026-12-04).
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
    // Caddy writes its request logs to the container's own output, which the limit above holds, never to a file of its own.
    for (const file of ["infra/Caddyfile", "infra/Caddyfile.selfhost"]) {
      const outputs = [...repoText(file).matchAll(/^\s*output\s+(\S+)/gm)].map((m) => m[1]);
      expect(outputs.filter((o) => o !== "stdout" && o !== "stderr"), file).toEqual([]);
    }
    // The local driver compresses the files it rotates, so the limit is on what is stored, not on the entries in it.
    expect(clauseText(privacyPolicy(), "3.2")).toContain(`no more than ${String(SERVER_LOG_MOST_MEGABYTES)} megabytes of stored log files`);
  });

  it("OpenAI: KWAZO asks it not to store a meal photo, and both pages say how long OpenAI may keep one", () => {
    const adapter = repoText("apps/api/src/modules/nutrition/vision.adapter.ts");
    expect(adapter).toMatch(/^\s+store: false,\r?$/m);
    expect(adapter).toMatch(new RegExp(`abuse-monitoring\\s+\\*\\s+copy \\(up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days\\)`));
    const said = `up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days to monitor for abuse and does not use`;
    expect(clauseText(privacyPolicy(), "3.8")).toContain(said);
    expect(JSON.stringify(washingtonHealthDataPolicy().sections.find((s) => s.id === "shared"))).toContain(said);
  });

  it("OpenAI's check of a member's photo: the Privacy Policy says it is made, what is sent, and that OpenAI keeps none of it", () => {
    // What leaves is in `photoCheck.routes.test.ts`, compared whole. The endpoint is the one OpenAI's own table gives no retention.
    const adapter = repoText("apps/api/src/modules/orgs/photoCheck/openai.adapter.ts");
    expect(adapter).toContain('"https://api.openai.com/v1/moderations"');
    const said = clauseText(privacyPolicy(), "3.14");
    expect(said).toContain("is checked for nudity before any other member can see it");
    expect(said).toContain("sends the photo to OpenAI without your name or email address");
    expect(said).toContain("OpenAI does not keep it and does not use it to train its models");
    expect(said).toContain("the photo is not shown and KWAZO does not keep it, unless you ask the staff to check it");
    expect(OUTSIDE_SERVICES.find((s) => s.id === "openai")?.gets).toContain("OpenAI does not retain these photographs");
  });

  it("OpenAI gets a photo only with its person's permission: the policy, the list of services and Washington's page say so, and how to withdraw it", () => {
    // What makes it true is run in `aiPhotos.routes.test.ts`: each route that sends a photo, with and without a yes.
    const meals = clauseText(privacyPolicy(), "3.8");
    expect(meals).toContain("KWAZO shares your photographs with OpenAI only with your permission. The Application asks you the first time, under the photograph, before it is sent, and asks separately");
    expect(meals).toContain("asks separately for photographs of meals and food labels and for the photographs described in Section 3.14");
    expect(meals).toContain(`You can also give either permission, and withdraw it at any time, under ${AI_PHOTOS_WORDS.title} in Settings.`);
    expect(clauseText(privacyPolicy(), "3.14")).toContain("If you have not given the permission for these photographs described in Section 3.8, the photo is not checked and is not added.");
    expect(clauseText(privacyPolicy(), "3.16")).toContain("give or withdraw a permission described in Section 3.8");
    expect(clauseText(privacyPolicy(), "4.2")).toContain(`turning off ${AI_PHOTOS_WORDS.title} in Settings`);
    expect(OUTSIDE_SERVICES.find((s) => s.id === "openai")?.gets).toMatch(/^Photographs only with the person's permission/);
    expect(JSON.stringify(washingtonHealthDataPolicy().sections.find((s) => s.id === "shared"))).toContain("A photograph is sent to it only with your permission");
  });

  it("an inactive business: the Privacy Policy gives the sweep's own months and notices", () => {
    const said = clauseText(privacyPolicy(), "8.4");
    expect(said).toContain(`for ${String(GONE_AFTER_MONTHS)} consecutive months`);
    expect(said).toContain(`at least ${String(FIRST_NOTICE_DAYS)} days, and again at least ${String(LAST_NOTICE_DAYS)} days, before the deletion date`);
    expect(said).toContain("if KWAZO holds no verified email address for any of them, no deletion takes place");
  });

  it("Washington's page gives the backups' own longest stay", () => {
    // Counted from the database's deletion, which for an account comes after its days to undo.
    expect(clauseText(washingtonHealthDataPolicy(), "5.3")).toContain(
      `removed from backup copies within ${String(BACKUP_MOST_DAYS)} days of its removal from KWAZO's database`,
    );
  });

  it("every cookie the server sets is one the policy names for what it does, and the website writes none of its own", () => {
    const COOKIE_IS: Record<string, WebsiteCookieId> = {
      ACCESS_COOKIE: "sign_in",
      REFRESH_COOKIE: "sign_in",
      OAUTH_STATE_COOKIE: "sign_in_guard",
      DOOR_COOKIE: "sign_in_guard",
      CHECKIN_DEVICE_COOKIE: "checkin_device",
      TRIAL_DEVICE_COOKIE: "trial_device",
      BROWSER_COOKIE: "known_browser",
    };
    const api = sourceFiles("apps/api/src", /\.ts$/).map((f) => readFileSync(f, "utf8"));
    // Whatever the first argument is: a name written as a string or a template is not one of the constants, and fails.
    const set = new Set(api.flatMap((t) => [...t.matchAll(/\.setCookie\(\s*([^,)]+?)\s*[,)]/g)].map((m) => m[1] ?? "")));
    expect([...set].filter((n) => !Object.hasOwn(COOKIE_IS, n))).toEqual([]);
    expect(Object.keys(COOKIE_IS).filter((n) => !set.has(n))).toEqual([]);
    expect(api.filter((t) => /header\(\s*["']set-cookie["']/i.test(t))).toEqual([]);
    expect(WEBSITE_COOKIES.map((c) => c.id).filter((id) => !Object.values(COOKIE_IS).includes(id))).toEqual([]);
    const web = sourceFiles("apps/web/src", /\.jsx?$/).filter((f) => /document\.cookie\s*=/.test(readFileSync(f, "utf8")));
    expect(web).toEqual([]);
    const said = clauseText(privacyPolicy(), "14.4");
    for (const c of WEBSITE_COOKIES) expect(said).toContain(c.what);
    expect(said).toContain("your recent searches, the menu sections you have folded, the notices you have closed, and the page to return to after signing in");
    // The member pages, and the workouts they kept in the browser, left the website (ROADMAP Stage 4 item 29).
    expect(said).not.toMatch(/workout/i);
  });

  it("the words move with their date: Last updated, and the version a person agrees to, never name two different texts", () => {
    const words = [privacyPolicy(), termsOfUse(), washingtonHealthDataPolicy()].map((d) => ({ title: d.title, lead: d.lead, sections: d.sections }));
    const hash = createHash("sha256").update(JSON.stringify(words)).digest("hex").slice(0, 16);
    // Red? The words of the Privacy Policy, the Terms or Washington's policy changed, here or through a number they are
    // written from. Set LEGAL_UPDATED_ON to the day of the change, and write that day and the new hash here. It is the
    // version people agree to (`appAge.ts`), so an app from before it is told to update at sign-up (RUNBOOK/test-server.md).
    expect({ on: LEGAL_UPDATED_ON, hash }).toEqual({ on: "2027-01-03", hash: "2c43c9b6748b6145" });
  });

  it("no words anybody reads are garbled: an arrow or a dash saved in the wrong encoding is found, in the policy and everywhere else", () => {
    // What "→", "–", "·" and "é" become when a tool reads a UTF-8 file as Windows-1252 and saves it again.
    const garbled = /\u00e2[\u20ac\u2020]|\u00c2[\u00a0-\u00bf]|\u00c3[\u0080-\u00bf]/;
    expect(["\u00e2\u2020\u2019", "\u00e2\u20ac\u201c", "\u00c2\u00b7", "\u00c3\u00a9"].every((w) => garbled.test(w))).toBe(true);
    expect(["→", "–", "·", "é", "SÃO PAULO", "â la carte"].some((w) => garbled.test(w))).toBe(false);
    const files = ["packages/shared/src", "apps/api/src", "apps/web/src", "apps/mobile/src"].flatMap((d) => sourceFiles(d, /\.[jt]sx?$/));
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter((f) => garbled.test(readFileSync(f, "utf8")))).toEqual([]);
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

  it("everything the admin page's people, businesses and codes routes send about a person is a line of 8.5's list", () => {
    const fields = (s: unknown, at: string): string[] => {
      if (s instanceof z.ZodObject) return Object.entries(s.shape).flatMap(([k, v]) => [`${at}${k}`, ...fields(v, `${at}${k}.`)]);
      if (s instanceof z.ZodArray) return fields(s.element, at);
      if (s instanceof z.ZodNullable || s instanceof z.ZodOptional) return fields(s.unwrap(), at);
      if (s instanceof z.ZodUnion) return s.options.flatMap((o) => fields(o, at));
      return [];
    };
    const sent = [
      adminPeopleResponseSchema, adminPersonDaysResponseSchema, adminDayResponseSchema, adminChangesResponseSchema,
      adminBusinessesResponseSchema, adminTrialDayResponseSchema, adminCodesResponseSchema, adminCodeResponseSchema, adminMakeCodesResponseSchema, adminSecondTrialResponseSchema,
      adminCloseResponseSchema, adminOpenResponseSchema, adminLooksResponseSchema,
    ].flatMap((s) => fields(s, ""));
    const usage = "Meal-scanning and route-planning usage, and the daily limits that apply to them.";
    const saved = "The number of meals, food labels, runs, workouts, and body measurements saved each day, without their contents.";
    const plan = "Subscription or plan information.";
    const blocked = "Whether KWAZO has blocked the account, with the date, the reason, and KWAZO's own note.";
    const closed = "Whether KWAZO has closed a business they own, with the date, the reason, and KWAZO's own note.";
    // Each field, and the line of 8.5 that names it; null for what says nothing about a person (lists, pages, a day's totals).
    const LINE: Record<string, string | null> = {
      changes: null, "changes.kind": null, "changes.id": null, "changes.at": null, "changes.business": null, "changes.person": null,
      "changes.person.name": "Name.", "changes.person.email": "Email address.",
      people: null, next: null, day: null, today: null, days: null, "days.day": null, person: null, totals: null,
      "totals.people": null, "totals.minutes": null, "totals.mealScans": null, "totals.routePlans": null, "totals.costMicro": null,
      id: null, "person.id": null, "people.id": null,
      // 14e: blocks. The businesses they own, for the box that blocks them; the address searched for, still blocked with no account.
      "people.block": blocked, "people.block.at": blocked, "people.block.reason": blocked, "people.block.note": blocked, "people.block.told": blocked,
      "people.staff": "The businesses they belong to.", "people.sameMailbox": "Email address.",
      "people.owns": null, "people.owns.name": "The businesses they belong to.", "people.owns.alone": "The businesses they belong to.",
      "people.emailProved": "Email address.", "people.you": null,
      kept: blocked, "kept.email": "Email address.", "kept.reason": blocked, "kept.until": blocked, "changes.reason": blocked,
      name: "Name.", "person.name": "Name.", "people.name": "Name.",
      email: "Email address.", "person.email": "Email address.", "people.email": "Email address.",
      signedUpAt: "Account registration or sign-up date.", "people.signedUpAt": "Account registration or sign-up date.",
      lastSeenAt: "Most recent visit or activity.", "people.lastSeenAt": "Most recent visit or activity.",
      "people.gyms": "The businesses they belong to.",
      zone: "Their device's time zone.", zoneFromPhone: "Their device's time zone.",
      "days.minutes": "Time spent using the Application.", "people.minutes": "Time spent using the Application.",
      "days.costMicro": "The cost to KWAZO of each user's meal scans and route plans.",
      "people.costMicro": "The cost to KWAZO of each user's meal scans and route plans.",
    };
    const lineOf = (whole: string): string | null | undefined => {
      // 14b: a "have a look" warning names a business and the older ones it is like, with the row of the list it is about.
      // The list is by owner (14b): each with their name, address, day of joining, whether they are blocked, and their businesses.
      const field = whole.replace(/^(?:looks\.business|owners\.businesses)(?=\.|$)/, "business");
      if (/^owners\.(?:name|email|joinedAt|blocked)$/.test(field)) return { name: "Name.", email: "Email address.", joinedAt: "Account registration or sign-up date.", blocked }[field.slice("owners.".length)];
      if (/^owners\.(?:id|total)$/.test(field)) return null;
      if (/^looks(?:\.(?:gymId|name|city|trialStartedOn|clues(?:\.(?:kind|gymId|name|plan))?))?$/.test(field)) return null;
      if (field === "looks.ownerEmail") return "Email address.";
      if (/^(?:took|total|emailed|plan)$/.test(field) || field === "owners") return null;
      if (/^business(?:es)?\.closure(?:\.(?:at|reason|note|told|canOpen|planCarriesOn))?$/.test(field)) return closed;
      if (/^business(?:es)?\.owners$/.test(field)) return "Name.";
      if (/^business(?:es)?\.ownersEmailed$/.test(field)) return "Email address.";
      if (Object.hasOwn(LINE, field)) return LINE[field];
      if (/^(?:days|people)\.(?:mealScans|routePlans)(?:\.(?:window|limit))?$/.test(field)) return usage;
      if (/^people\.(?:own(?:\.(?:interval|from|status|renews|periodEnd|test))?)$/.test(field)) return plan;
      if (/^changes\.(?:feature|perDay)$/.test(field)) return usage;
      // 14d: a business's owner is a person; the business itself, its plan and its free trial codes are not. Kd's own note on a
      // code can name whoever it is for.
      if (/^business(?:es)?\.ownerName$/.test(field) || /^(?:changes|codes?)\.note$/.test(field)) return "Name.";
      if (/^business(?:es)?\.ownerEmail$/.test(field)) return "Email address.";
      if (/^business(?:es)?(?:\.(?:id|name|city|signedUpAt|members|plan(?:\.(?:kind|lastDay|state|on|paid))?|give|today))?$/.test(field)) return null;
      if (/^changes\.(?:from|to|count|days|firstLetters)$/.test(field)) return null;
      if (/^codes?(?:\.(?:id|code|firstLetters|days|madeAt|usableUntil|state|used(?:\.(?:business|at))?))?$/.test(field)) return null;
      if (field === "usableUntil" || field === "hasAccount") return null;
      if (/^(?:days|people)\.used(?:\.[a-zA-Z]+)?$/.test(field)) return saved;
      return undefined;
    };
    expect(sent.filter((f) => lineOf(f) === undefined)).toEqual([]);
    const said = clauseText(privacyPolicy(), "8.5");
    expect([...new Set(sent.map(lineOf))].filter((l): l is string => typeof l === "string" && !said.includes(l))).toEqual([]);
  });

  it("each rep's numbers: every one a phone may send of a set the camera counted is named in 3.6 (65i-b)", () => {
    const policy = JSON.stringify(privacyPolicy());
    const WORDS: Record<string, string> = {
      at: "when in the set it began",
      outMs: "how long it took",
      backMs: "how long it took",
      range: "how far it went",
      depth: "how far it went",
      back: "how far it came back",
      tempo: "how its pace and steadiness compared with your other repetitions",
      stability: "how its pace and steadiness compared with your other repetitions",
      technique: "how many of the form errors checked in it were not made",
      steadyRule: "what moved most when it should have stayed still",
      short: "how many repetitions did not go far enough to count",
    };
    const section = policy.slice(policy.indexOf("3.6. Camera-Based Exercise Analysis"), policy.indexOf("3.7. Nutrition"));
    expect(section.length).toBeGreaterThan(500);
    for (const field of Object.keys(setQualitySchema.shape)) expect(section, field).toContain(WORDS[field] ?? `(no words for ${field})`);
    expect(Object.keys(WORDS).sort()).toEqual(Object.keys(setQualitySchema.shape).sort());
  });

  it("notifications: each kind starts on and has its own switch on the phone, and reminders to train start off, as 4.5 says", () => {
    const kinds = [...repoText("apps/api/src/db/schema/identity.ts").matchAll(/^\s+(push[A-Z]\w*): boolean\("push_[a-z_]+"\)\.notNull\(\)\.default\((true|false)\),/gm)];
    expect(kinds.length).toBeGreaterThan(5);
    expect(kinds.filter((k) => k[2] !== "true").map((k) => k[1])).toEqual([]);
    const switches = /export type PushSwitch = ([^;]+);/.exec(repoText("apps/mobile/src/screens/Settings.tsx"))?.[1] ?? "";
    expect([...switches.matchAll(/"(push[A-Za-z]+)"/g)].map((m) => m[1]).sort()).toEqual(kinds.map((k) => k[1]).sort());
    expect(repoText("apps/api/src/db/schema/reminders.ts")).toMatch(/isOn: boolean\("is_on"\)\.notNull\(\)\.default\(false\),/);
    const said = clauseText(privacyPolicy(), "4.5");
    expect(said).toContain("Notifications, which you can switch off for each kind in the Application's settings or in your device's settings.");
    // One table, starting off, holds the workout reminder and the three meal reminders.
    expect(repoText("apps/api/src/db/schema/reminders.ts")).toMatch(/kind\} IN \('workout','breakfast','lunch','dinner'\)/);
    expect(said).toContain("Reminders to train or to log a meal, which are sent only if you switch them on.");
  });

  it("an owner of an open business cannot delete their account, in the app or on the website, until someone else is the owner", () => {
    const service = repoText("apps/api/src/modules/users/service.ts");
    const deleters = [...service.matchAll(/^export async function ((?:request)?[dD]elete\w*)\([\s\S]*?\r?\n\}\r?\n/gm)];
    expect(deleters.map((d) => d[1]).sort()).toEqual(["deleteAccount", "deleteAccountByEmail", "requestDeleteCode", "requestDeleteCodeByEmail"]);
    // The website's code goes to any address, so that nobody learns whether it owns a business; its Delete refuses an owner.
    for (const d of deleters.filter((x) => x[1] !== "requestDeleteCodeByEmail")) expect(d[0], d[1]).toMatch(/await refuseOwner\(deps, /);
    expect(repoText("apps/api/src/modules/users/repo.ts")).toMatch(/WHERE owner_user_id = \$\{userId\} AND status = 'active'/);
    expect(clauseText(privacyPolicy(), "11.3")).toContain("first makes someone else the owner of each business they own, and can then delete their account");
    expect(clauseText(termsOfUse(), "10.1")).toContain("If you own a business that uses KWAZO, you first make someone else the owner of each business you own.");
  });

  it("members under 18: a business keeps their records and a parent or guardian signs their agreement, as the policy says", () => {
    const service = repoText("apps/api/src/modules/orgs/agreement/service.ts");
    expect(service).toMatch(/body\.signer === "person" && minor === true\) throw/);
    expect(clauseText(privacyPolicy(), "12.5")).toContain("an agreement signed by their parent or guardian");
  });

  it("somebody under the app's age is deleted at once and nothing kept, and an under-18 is held to the limits 12.3 names, as the code does (14e-i)", () => {
    expect(repoText("apps/api/src/modules/users/service.ts")).toMatch(/if \(age < appAgeFor\(\[countryOfTimeZone\(body\.timeZone\), countryOfLocale\(body\.locale\)\]\)\) \{\s+await turnAway/);
    expect(repoText("apps/api/src/modules/privacy/repo.ts")).toMatch(/date_of_birth = NULL/);
    expect(repoText("apps/api/src/modules/orgs/posts/service.ts")).toMatch(/if \(shape\.photos > 0\) await requireMayAddPhotos\(deps\.sql, userId, deps\.now\(\)\);/);
    expect(repoText("apps/api/src/modules/plan/maths.ts")).toMatch(/input\.age < ADULT_AGE \|\| input\.under18 === true\) reasons\.push\("under_18"\)/);
    expect(clauseText(privacyPolicy(), "12.2")).toContain("your account is deleted at once and KWAZO keeps none of your information");
    expect(clauseText(privacyPolicy(), "12.3")).toContain("you cannot add a photo of yourself, or photos to the posts on a business's page");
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
      /UPDATE sign_in_codes SET used_at = now\(\)(?:, family_id = \$\{familyId\}::uuid)?\r?\n\s+WHERE id = \$\{id\} AND used_at IS NULL AND expires_at > now\(\)/,
    );
    expect(clauseText(privacyPolicy(), "13.1")).toContain("sign-in codes expire shortly after they are sent, can be used only once");
  });

  it("the app's own key is kept in the phone's secure storage and sent at sign-in, as 3.2 and 13.1 say (12f)", () => {
    // Where the key is kept. That the app sends it is proven where it runs: apps/mobile/test/screens/signIn.test.tsx
    // reads the key from the key store's stand-in and finds it in each sign-in's body.
    expect(repoText("apps/mobile/src/session/keyStore.ts")).toMatch(/phoneDeviceKeyStore: KeyStore = \{[\s\S]*?SecureStore\.setItemAsync\("device-key"/);
    expect(clauseText(privacyPolicy(), "3.2")).toContain("the Application keeps a random identifier in your device's secure storage; KWAZO keeps only a non-reversible form of each identifier");
    expect(clauseText(privacyPolicy(), "3.2")).toContain("A sign-in that cannot be recognized, such as one in an earlier version of the Application, is treated as new.");
    expect(clauseText(privacyPolicy(), "13.1")).toContain("New sign-ins: when your account is signed in on a browser or device it has not used before, KWAZO emails you");
  });

  it("the email to a business's owners about a new version keeps what 3.16 says, and never an address (15d)", () => {
    const migration = repoText("apps/api/drizzle/0261_business_notices.sql");
    const columns = [...(/CREATE TABLE "gym_business_notices" \(([\s\S]*?)\r?\n\);/.exec(migration)?.[1] ?? "").matchAll(/^\s+"([a-z_]+)"/gm)].map((m) => m[1]);
    expect(columns).toEqual(["id", "gym_id", "document", "version", "claimed_at", "takes_effect_on", "sent_at", "recipients", "retry_owner_ids"]);
    expect(clauseText(privacyPolicy(), "3.16")).toContain(
      "When KWAZO publishes a new version of either document, we email the business's owners about it and keep, for that business, when they were emailed, how many owners the email went to, and the day the new version takes effect for it. If the email cannot be sent to one of the owners, we also keep which owner it was, so that we can send it to them again, until it is sent or it is too late to give them the notice our Business Terms promise. We do not keep a copy of the email or the addresses it went to.",
    );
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

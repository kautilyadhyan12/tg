// KWAZO's own documents for the people who use it (ROADMAP Stage 5 item 21b-i; Stage 4 item 3): the
// Privacy Policy, the Terms of Use and the page Washington State's law asks for. Written by us with no
// lawyer (rulings/2026-10-23-18u-i.md): each law's own list and what the code really does. The web shows
// them at the three addresses below and the phone opens them there. Written in standard clause language,
// KWAZO's commitments first (Kd, 2026-12-03, rulings/2026-12-03-15a.md; rewritten in Stage 4 item 15b).
//
// They say only what is true. The api's tests hold them to the code: every outside service the server
// can be switched on for is named in OUTSIDE_SERVICES or said to receive nothing about a person, and
// every table the Day-14 purge keeps is covered by KEPT_AFTER_DELETION (apps/api/test/legal.unit.test.ts);
// every fact they stated before the rewrite is still stated (apps/api/test/legalFactsKept.unit.test.ts).
// A job that makes the app collect or send something new changes these words in the same pull request
// (Kd, 2026-11-08, rulings/2026-11-08-21b-i.md), and they are read again whole before publishing.
// KWAZO is a fitness and nutrition app, never called a health app (Kd, 2026-11-08).
import { ACCOUNT_UNDO_DAYS, BLOCKED_SIGN_IN_KEEP_DAYS, GYM_GONE_AFTER_MONTHS, GYM_GONE_FIRST_NOTICE_DAYS, GYM_GONE_LAST_NOTICE_DAYS } from "./privacy.js";
import { SHARED_COMPUTER_RULES } from "./auth.js";
import { OWNER_ALERT_KEEP_DAYS } from "./ownerAlerts.js";
import { KNOWN_BROWSER_KEEP_DAYS, SIGN_IN_ALERT_KEEP_DAYS } from "./signInAlerts.js";

export const LEGAL_PATHS = {
  privacy: "/privacy",
  terms: "/terms",
  washington: "/washington-health-data",
  deleteAccount: "/delete-account",
  businessTerms: "/business-terms",
  dataAgreement: "/data-processing-agreement",
} as const;

/** The day the words below last changed, `YYYY-MM-DD`. */
export const LEGAL_UPDATED_ON = "2027-01-03";

/** A report made with Report this page on a business's website is deleted this many days after it was sent, looked at or
 *  not (round one of Q6, H2): the 180 days India's IT Rules (rule 3(1)(g)) keep the records behind a removed page. */
export const WEBSITE_REPORT_KEEP_DAYS = 180;

/** Who provides KWAZO (Kd, 2026-11-08: his full name; RULINGS 2026-09-15). The documents name him in the standard
 *  form, "trading as KWAZO" (Kd, 2026-12-03, rulings/2026-12-03-15a.md). */
export const LEGAL_OWNER = "Kautilya Darshan Baruah";

/** The facts chosen when the server goes online (ROADMAP Stage 5 item 21a): the support address (the api's
 *  SUPPORT_EMAIL, the same one) and the company and country the server runs in. Until then the pages say
 *  they are added before KWAZO is published. */
export interface LegalFacts {
  supportEmail: string | null;
  hosting: { company: string; place: string } | null;
}
export const LEGAL_FACTS: LegalFacts = {
  // Forwarded to Kd's Gmail by Cloudflare Email Routing (21a-ii), and the api's SUPPORT_EMAIL on the server.
  supportEmail: "support@getkwazo.com",
  // The test server (21a-i, RUNBOOK/test-server.md): AWS's free plan opens Sydney alone.
  hosting: { company: "Amazon Web Services (AWS)", place: "Sydney, Australia" },
};

/** How long the test server's nightly copy is kept (21a-ii): the backup bucket's lifecycle rule, 14 days
 *  for a copy and 14 more for an earlier version of it (RUNBOOK/test-server.md, "Backups"). */
export const BACKUP_KEEP_DAYS = 14;
/** The most a deleted thing can stay in a copy: S3 rounds each rule's day up to the next midnight UTC and
 *  removes the object some time after that, so a day is added to each of the two periods. The bucket's
 *  rule and BACKUP_KEEP_DAYS change together: the machine's role cannot read the rule to check it. */
export const BACKUP_MOST_DAYS = 2 * (BACKUP_KEEP_DAYS + 1);

/** The server's own logs (infra/docker-compose.selfhost.yml, `x-logs`): every service keeps at most five files of 20
 *  megabytes, the oldest deleted as a new one starts. The test reads that file. */
export const SERVER_LOG_MOST_MEGABYTES = 100;
/** How long OpenAI may keep a meal photo to watch for abuse, though KWAZO sends it with `store: false`
 *  (OpenAI's "Your data" guide, read 2026-10-28; apps/api/src/modules/nutrition/vision.adapter.ts). */
export const OPENAI_ABUSE_KEEP_DAYS = 30;

export type LegalBlock =
  | { kind: "p"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "list"; items: readonly string[] }
  | { kind: "table"; head: readonly string[]; rows: readonly (readonly string[])[] }
  | { kind: "links"; items: readonly { label: string; to: string }[] };

export interface LegalSection {
  id: string;
  heading: string;
  blocks: readonly LegalBlock[];
}

export interface LegalDocument {
  title: string;
  /** A document a business agrees to carries its own version, which a business's owner is asked to agree to again when
   *  it moves (ROADMAP Stage 4 item 15), and its own date; the others share LEGAL_UPDATED_ON. */
  version?: string;
  updatedOn?: string;
  /** The opening paragraphs, before the first section. */
  lead: readonly string[];
  sections: readonly LegalSection[];
}

/** "8 November 2026". */
export function legalDayText(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${String(d ?? "")} ${months[(m ?? 1) - 1] ?? ""} ${String(y ?? "")}`;
}

const p = (text: string): LegalBlock => ({ kind: "p", text });
const h3 = (text: string): LegalBlock => ({ kind: "h3", text });
const strong = (text: string): LegalBlock => ({ kind: "strong", text });
const list = (...items: string[]): LegalBlock => ({ kind: "list", items });

/** How the three documents everybody accepts open: KWAZO, a fitness and nutrition application. Who provides it is said
 *  further down, never in the first sentence (Kd, 2026-12-04, rulings/2026-12-04-15c.md). */
export const KWAZO_IS = `KWAZO ("KWAZO," "we," "us," or "our"), a fitness and nutrition application`;

/** Who KWAZO is in law, in the standard "trading as" form (Kd, 2026-12-03): each of the five documents says it once, in
 *  its definitions or where it gives its contact details (Kd, 2026-12-04). */
export const KWAZO_PARTY = `${LEGAL_OWNER}, trading as KWAZO, based in India`;

const emailNow = (facts: LegalFacts): string =>
  facts.supportEmail === null
    ? "Our contact email address will be included in this Policy before the official publication of KWAZO."
    : `Our contact email address is ${facts.supportEmail}.`;

/** Where questions are sent: the support address, or what stands for it before one is chosen. */
const supportAt = (facts: LegalFacts): string => facts.supportEmail ?? "the contact email address shown on the KWAZO website";

/** The cookies KWAZO's server sets, each with what it is for. The api's test ties this list to every cookie the server
 *  sets (legal.unit.test.ts). */
export const WEBSITE_COOKIES = [
  { id: "sign_in", what: "keep you signed in" },
  { id: "sign_in_guard", what: "protect sign-in with Google and access to KWAZO's administration page" },
  { id: "checkin_device", what: "recognize a business's check-in device" },
  { id: "trial_device", what: "allow one free business trial for each device" },
  { id: "known_browser", what: "recognize a browser you have signed in on before, so that we can email you when your account is signed in on a new one" },
] as const;
export type WebsiteCookieId = (typeof WEBSITE_COOKIES)[number]["id"];

/** The companies that handle people's data for us, each with what it receives. The api's test ties each
 *  one to the settings that switch it on. `healthData`: it may receive what Washington's law calls consumer
 *  health data (a meal photo, notification words, a run's map), so Washington's page names it too. `businessData`: it
 *  may receive personal data a business keeps in KWAZO (its member list, its members' payments, its messages to them), so
 *  the Data Processing Agreement lists it as a subprocessor; the others serve people's own accounts or KWAZO's billing. */
export const OUTSIDE_SERVICES = [
  {
    id: "openai",
    healthData: true,
    businessData: false,
    name: "OpenAI",
    forWhat: "Identifies food items from meal photographs and product packaging labels, and verifies food names. Checks for nudity in the photographs members add of themselves and to their posts, before they are shown.",
    gets: `Photographs only with the person's permission, which the Application asks for before the first one and which can be withdrawn in Settings. Submitted photographs with location and capture-time metadata removed, together with food names and quantities. Names and email addresses are not provided. OpenAI may retain this content for up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days to monitor for abuse and does not use it to train its models. For the nudity check: the photograph only, with location and capture-time metadata removed, and never a name or an email address. OpenAI does not retain these photographs and does not use them to train its models.`,
  },
  {
    id: "resend",
    healthData: false,
    businessData: true,
    name: "Resend",
    forWhat: "Delivers emails, including authentication codes, invitations, receipts, reminders, and a business's request to add a payment card.",
    gets: "The recipient's email address and the contents of the relevant email.",
  },
  {
    id: "firebase",
    healthData: true,
    businessData: true,
    name: "Google Firebase",
    forWhat: "Delivers push notifications to users' devices.",
    gets: "Device notification tokens or addresses and the contents of notifications.",
  },
  {
    id: "apple_push",
    healthData: true,
    businessData: true,
    name: "Apple Push Notification service",
    forWhat: "Delivers push notifications to users' iPhones.",
    gets: "Device notification tokens or addresses and the contents of notifications.",
  },
  {
    id: "google_sign_in",
    healthData: false,
    businessData: false,
    name: "Google Sign-In",
    forWhat: "Enables users to authenticate through their Google accounts, where selected.",
    gets: "Google receives information indicating that the user is signing in to KWAZO. Google provides KWAZO with the user's Google identifier, email address, and name.",
  },
  {
    id: "apple_sign_in",
    healthData: false,
    businessData: false,
    name: "Sign in with Apple",
    forWhat: "Enables users to authenticate through their Apple Accounts on iPhones, where selected, and ends that sign-in when they delete their KWAZO account or the sign-in is otherwise ended.",
    gets: "Apple receives information indicating that the user is signing in to KWAZO, and KWAZO's request to end the sign-in when the user deletes their account, when a change of email address ends the sign-in, when a sign-in is not completed, or when the user authorizes KWAZO again. Apple provides KWAZO with the user's Apple identifier, an email address (the user's own, or a private address that Apple forwards to it, as the user chooses), and, the first time, the name the user chooses to share.",
  },
  {
    id: "cloudflare",
    healthData: false,
    businessData: true,
    name: "Cloudflare",
    forWhat: "Provides automated bot-verification checks when an unusually high number of authentication codes is requested, on business enquiry forms, and on Report this page.",
    gets: "The user's IP address and browser-related information while the verification check is displayed.",
  },
  {
    id: "openfreemap",
    healthData: true,
    businessData: false,
    name: "OpenFreeMap",
    forWhat: "Provides map rendering within the mobile Application.",
    gets: "The user's IP address and information identifying the map area displayed on the device.",
  },
  {
    id: "sentry",
    healthData: false,
    businessData: true,
    name: "Sentry",
    forWhat: "Identifies and reports errors occurring in KWAZO's server infrastructure.",
    gets: "Technical information relating to application code failures. User-submitted content, names, and email addresses are not provided.",
  },
  {
    id: "square",
    healthData: false,
    businessData: true,
    name: "Square",
    forWhat: "Processes card payments for participating businesses that use Square and maintains payment cards on file for those businesses.",
    gets: "The user's name, email address, phone number, and payment card information. KWAZO retains only the card brand, last four digits, and expiration date.",
  },
  {
    id: "paddle_razorpay",
    healthData: false,
    businessData: false,
    name: "Paddle and Razorpay",
    forWhat: "Process subscription payments made by participating businesses for KWAZO plans.",
    gets: "The payer's email address and country. Razorpay additionally receives the business's payment-related phone number.",
  },
  {
    id: "revenuecat",
    healthData: false,
    businessData: false,
    name: "RevenueCat",
    forWhat: "Records purchases of KWAZO plans and of extra photo scans made through Google Play or the Apple App Store, and tells KWAZO which plan a user has and until when, and which extra photo scans they have bought.",
    gets: "An identifier that KWAZO creates for the user's purchases and uses for nothing else, not their name, email address, or KWAZO account identifier; the purchase details that Google Play or the Apple App Store provide, such as the plan, its dates, the price paid, and the country of purchase; and, once the user opens KWAZO Pro or the box that sells extra photo scans in the Application, their device's IP address, from which RevenueCat finds their country.",
  },
] as const;
export type OutsideServiceId = (typeof OUTSIDE_SERVICES)[number]["id"];

/** What is kept after an account is deleted for good, and for how long. The api's test ties every table
 *  the purge keeps to one of these. */
export const KEPT_AFTER_DELETION = [
  {
    id: "tombstone",
    what: "An account existence record, without the user's name or email address",
    howLong: "Retained so that the records described below remain correctly linked.",
  },
  {
    id: "consent",
    what: "Records of acknowledged notices and agreements, including the text accepted and the time of acknowledgment",
    howLong: "Retained for six years following account deletion as evidence of the user's acknowledgment or agreement.",
  },
  {
    id: "signed_papers",
    what: "Waivers and agreements signed with a participating business, including the name entered by the user",
    howLong: "Retained for up to six years on behalf of the business as evidence of the relevant agreement.",
  },
  {
    id: "business_records",
    what: "Business-controlled records, including memberships, a cancellation made in the app, the reason picked for it and whether the membership was kept afterwards, visits, bookings, payments, bills, notes, and the last four digits of a payment card",
    howLong: "Retained until the business deletes the information, or until it is deleted with the business's member list under Section 8.4 (Inactive Business Data).",
  },
  {
    id: "business_content",
    what: "Information created or configured by a user while acting as business staff, including posts, events, classes, challenges, meal plans, run plans, and the business's website, with the coaches it shows there",
    howLong: "Retained for as long as the participating business continues to maintain the relevant information.",
  },
  {
    id: "staff_hours",
    what: "The hours a user recorded as a member of a business's staff: each clock-in and clock-out, whether a time was added later, and each approval and correction, with its reason and the person who made it; and the classes they taught and the personal training sessions they gave, with the person who recorded or corrected them",
    howLong: "Retained for as long as the participating business continues to maintain its record of the hours its staff worked. Following account deletion, the individual is displayed as a deleted user.",
  },
  {
    id: "money_records",
    what: "Invoices and billing records relating to a participating business's KWAZO subscription, and the record of a KWAZO plan or of extra photo scans bought in the Application, with its dates",
    howLong: "Retained for the period required under applicable tax laws.",
  },
  {
    id: "change_log",
    what: "Application change logs recording the identity of the individual making a change, the change performed, and the time of the change, and the record of which owner accepted KWAZO's Business Terms for a business",
    howLong: "Retained for service security and dispute-resolution purposes. Following account deletion, the individual's identity is displayed as a deleted user.",
  },
  {
    id: "security_emails",
    what: "Security emails sent to a business's owners about a change made in the business's account, including the name of the individual who made the change and the browser used",
    howLong: `Deleted ${String(OWNER_ALERT_KEEP_DAYS)} days after the change.`,
  },
  {
    id: "blocked_sign_in",
    what: "If the account was blocked by KWAZO when it was deleted, or when a change of its email address was undone, a one-way coded form (a hash) of the email address it no longer has and of the Google or Apple account that was linked to it, with the reason for the block and without the user's name or email address, so that the same sign-in does not open a new account",
    howLong: `Deleted ${String(BLOCKED_SIGN_IN_KEEP_DAYS)} days after the account deletion request or the undone change, or when the block ends.`,
  },
  {
    id: "totals",
    what: "Aggregated information without personal names, including daily business statistics, KWAZO's operating costs, and leaderboards with names removed",
    howLong: "Retained in a form that does not identify the individual and is therefore no longer associated with that person's identity.",
  },
] as const;
export type KeptAfterDeletionId = (typeof KEPT_AFTER_DELETION)[number]["id"];

export function privacyPolicy(facts: LegalFacts = LEGAL_FACTS): LegalDocument {
  const support = supportAt(facts);
  const cookies = WEBSITE_COOKIES.map((c) => c.what);
  return {
    title: "Privacy Policy",
    lead: [
      `This Privacy Policy ("Policy") explains how ${KWAZO_IS}, collects, uses, shares, retains, and protects personal information when you use the KWAZO mobile application (the "Application"), the KWAZO website, and related services (together, the "Services").`,
      "KWAZO is used by individuals who train on their own and by the members, owners, and staff of gyms, fitness studios, and other fitness businesses. This Policy describes the personal information KWAZO collects, the purposes for which it is used, the parties that receive it, how long it is kept, and the rights and choices available to you. Section 1 summarizes KWAZO's principal commitments.",
    ],
    sections: [
      {
        id: "commitments",
        heading: "1. Our Privacy Commitments",
        blocks: [
          p("1.1. No sale of personal information. KWAZO does not sell your personal information and does not share it with others for their own marketing or advertising."),
          p("1.2. No advertising or analytics tools. KWAZO does not display advertisements and does not use advertising or analytics tools. KWAZO does not track you across other companies' applications or websites. The usage information described in Section 3.17 is recorded by KWAZO itself, without any third-party tool."),
          p("1.3. No training of artificial intelligence models. Personal information collected through KWAZO is not used to train artificial intelligence models."),
          p("1.4. Camera images remain on your device. Camera-based exercise analysis is performed on your device, and no video or photograph from it is recorded, stored, or transmitted, as described in Section 3.6."),
          p("1.5. Your choices when you join a fitness business. Before you join a gym or other fitness business, the Application shows you what the business will be able to see. Your meals and body measurements are shared with it only if you allow it, and your running routes, heart rate, and health screening answer are not shared with it, as described in Section 7."),
          p("1.6. Access and deletion. You may download a copy of your information and delete your account at any time, as described in Sections 10 and 11."),
          p("1.7. Security. KWAZO protects personal information with the measures described in Section 13."),
          p("1.8. Notice of changes. KWAZO will notify you before a material change to this Policy takes effect, as described in Section 15."),
        ],
      },
      {
        id: "scope",
        heading: "2. Scope of This Policy",
        blocks: [
          p("2.1. For the personal information processed in connection with individual KWAZO accounts and the operation of the Application, KWAZO determines the purposes and means of processing."),
          p("2.2. Where a gym, fitness studio, or other fitness business uses KWAZO to manage its members, prospective members, payments, or other business records, that business determines how its records are used, and KWAZO processes them on the business's behalf, as set out in the KWAZO Business Terms and Data Processing Agreement."),
          p("2.3. This Policy applies to everyone who uses the Services: individuals who train on their own, members of participating fitness businesses, business owners, and authorized staff. Section 3 describes the information KWAZO collects, according to the features each person uses. The following Sections apply according to your relationship with KWAZO:"),
          {
            kind: "links",
            items: [
              { label: "Independent Users: individuals who use KWAZO for their own fitness and nutrition activities. See Section 6.", to: "#on-your-own" },
              { label: "Fitness Business Members: individuals who belong to a gym, studio, or other fitness business that uses KWAZO. See Section 7.", to: "#members" },
              { label: "Business Owners and Staff: individuals who operate or work for a business that uses KWAZO. See Section 8.", to: "#businesses" },
              { label: "Individuals Added by a Business: individuals whose information a participating business keeps but who do not use the Application themselves. See Section 9.", to: "#added-by-a-business" },
            ],
          },
          p(`2.4. ${emailNow(facts)} Questions about this Policy may be sent to that address at any time.`),
        ],
      },
      {
        id: "what-we-collect",
        heading: "3. Personal Information We Collect",
        blocks: [
          p("KWAZO collects the following categories of personal information, depending on the features you use."),
          h3("3.1. Account and Registration Information"),
          p("We collect the information needed to create and administer your account:"),
          list(
            "Your name and email address.",
            "Your date of birth, which you give when you first open the Application and can change in Settings. KWAZO uses it to work out your age. If the date you gave makes you under 18, KWAZO changes it to a date that makes you 18 or over only when you write to KWAZO. It is not shown to any business.",
            "Your agreement to these Terms of Use and this Privacy Policy, and to the fitness notice shown when you first open the Application: which version you agreed to and when. If you are under 18, your parent's or guardian's agreement in the same way.",
            "Your device's time zone.",
            "Your preferred measurement units.",
          ),
          p("When you give your date of birth, KWAZO also reads your device's time zone and its language and region setting, to work out which minimum age applies where you are (Section 12). The language and region setting is not kept."),
          p("If you choose to sign in with Google, Google provides KWAZO with your Google account identifier, email address, and name."),
          p("If you choose to sign in with Apple on an iPhone, Apple provides KWAZO with your Apple account identifier, an email address, and, the first time, the name you choose to share. If you choose to hide your email address, Apple gives KWAZO a private address that forwards to your own, and KWAZO's emails reach you through it. You can change the email address of your KWAZO account in Settings."),
          h3("3.2. Authentication and Sign-In Information"),
          p("To keep your account secure and prevent unauthorized access, we collect:"),
          list(
            "The date and time of each sign-in.",
            "The Internet Protocol (IP) address used to sign in.",
            "Information identifying the browser or mobile device used to sign in.",
            `Whether you selected "Shared computer" when signing in on the website and, if you did, when that sign-in was last used, so that it can end after ${String(SHARED_COMPUTER_RULES.idleMinutes)} minutes without use.`,
            "When you enter a code sent to your email to confirm your identity before changing a business's payment account, the time the code was entered and the sign-in in which it was entered.",
            `When your account is signed in on a browser or device it has not used before: the time of the sign-in, the name of the browser or type of device (for example, "Chrome on Windows" or "KWAZO app on Android"), and whether you signed in with an email code, with Google, or with Apple. These are sent in a security email to the email address your account had at the time, so that you can sign your account out on all devices if the sign-in was not yours, and the email's record is deleted ${String(SIGN_IN_ALERT_KEEP_DAYS)} days after the sign-in. To recognize a browser or device, the website keeps a random identifier in a cookie on that browser, and the Application keeps a random identifier in your device's secure storage; KWAZO keeps only a non-reversible form of each identifier, with when it was last used. A browser or device not used for ${String(KNOWN_BROWSER_KEEP_DAYS)} days is forgotten. A sign-in that cannot be recognized, such as one in an earlier version of the Application, is treated as new.`,
            `When a business's payment account, owners, staff, staff permissions, registered name or tax numbers are changed, or its member list is downloaded, the name of the browser and type of device used (for example, "Chrome on Windows"). This is included, with the name of the person who made the change and the time of the change, in a security email sent to each owner of the business, so that an owner can sign that person out if the change was not expected. It is deleted ${String(OWNER_ALERT_KEEP_DAYS)} days after the change.`,
          ),
          p("If you sign in with Apple, KWAZO keeps a token that Apple gives for that sign-in, stored encrypted. KWAZO sends the token back to Apple, to end KWAZO's access to that Apple sign-in, and then deletes it, when you delete your account, when a change of your email address (or undoing one) ends the Apple sign-in, when the sign-in is not completed, and when you authorize KWAZO again at Apple and a new token replaces it."),
          p(`KWAZO's servers also record the IP address of each request in server logs, to keep the Services secure. These logs are kept on a rolling basis: each part of KWAZO's server software keeps no more than ${String(SERVER_LOG_MOST_MEGABYTES)} megabytes of stored log files, and older entries are deleted automatically.`),
          p("If KWAZO blocks your account for breaking the Terms of Use, KWAZO keeps the date, the reason, which is given to you, the date the block ends, and any note KWAZO makes about its decision, for as long as you have your account."),
          p("If KWAZO closes a business for breaking the Business Terms, KWAZO keeps the date, the reason, which is given to its owners, the date the business is opened again, and any note KWAZO makes about its decision. The note is deleted with the account of the business's owner."),
          h3("3.3. Fitness Profile and Onboarding Information"),
          p("During account setup, and afterwards on the pages that first use them, we collect information used to personalize fitness and nutrition features:"),
          list(
            "Sex. Your age is worked out from your date of birth (Section 3.1) and is not asked again.",
            "Height.",
            "Target body weight.",
            "Fitness level and fitness goals.",
            "Preferred training days.",
            "Training locations and available exercise equipment.",
            "Dietary preferences and dietary information.",
            "Preferred number of meals per day.",
            "Training pace, daily activity level, session length, preferred workout time, and push-up and plank results.",
          ),
          p("Your answer regarding sex is also used to select the male or female body figure shown in the Exercise Library. The selected figure is stored on your device so that it can be displayed without an internet connection, and it is removed from your device when you delete your account."),
          h3("3.4. Health-Related Screening Information"),
          p("KWAZO asks whether you have a medical condition, physical injury, or pregnancy that requires special care and, if you answer yes, whether a qualified professional has cleared you to train. Each is a yes-or-no question."),
          p("KWAZO does not request or collect the name or details of any particular medical condition."),
          p("Where your answer indicates a relevant health consideration, the Application applies additional caution when providing fitness guidance: it does not plan a calorie deficit for you, and, until you tell us that a qualified professional has cleared you, it pauses run plans and training goals and challenges."),
          h3("3.5. Workout and Exercise Information"),
          p("We collect information generated through your fitness activities, including:"),
          list(
            "Workouts and exercise sessions.",
            "Exercise sets and repetition counts.",
            "Exercise durations and recorded times.",
            "The name of each workout, the weight used in each set, and the rest taken between sets.",
            "The effort you report for a workout.",
            "The body weight used to calculate a workout's calories.",
            "Saved workouts: the workouts you save to do again, with their names and each exercise's sets, targets, weight, and rest.",
            "The sets, repetitions or times, weights, and rest periods you set for an exercise on its page, so that you start from your own settings on any device.",
            "Exercise form scores.",
            "Training streaks.",
            "Badges and achievements.",
            "Participation in challenges.",
          ),
          p("The following are also stored on your device, so that your workouts are available without an internet connection, and are removed from your device when you delete your account:"),
          list(
            "The exercises you add to My Workout, the name you give it, and the settings you choose for each exercise.",
            "A copy of the workouts you save to do again.",
            "The settings you choose for an exercise on its page.",
            "A workout in progress, which is saved on your device at every step.",
            "The date you last did each exercise in a workout, so that the exercise's pictures, video, and voice instructions stay on your device while you use it. Each date is removed the first time you open the Application 90 days or more after it.",
            "How many workouts the coach has told you how to do each exercise in, and when, so that the instructions are not repeated in every workout.",
          ),
          p("A workout you finish, with the effort you report for it, and any saved workout you add or delete or exercise setting you change, is kept on your device until it reaches our servers, so that nothing you record is lost when the Application closes or there is no internet connection."),
          h3("3.6. Camera-Based Exercise Analysis"),
          p("Certain features use your device's camera to analyze exercise movements and provide feedback. This analysis is performed locally on your device and operates only while you are actively using the relevant exercise feature."),
          p("KWAZO does not record, store, or transmit video footage or photographs obtained through this functionality. The camera's images are not transmitted to KWAZO's servers, are not accessible to KWAZO or any other person, and are discarded when the exercise session ends."),
          p("Only the resulting exercise information is retained, in text or numerical form:"),
          list(
            "Repetition counts.",
            "Exercise sets.",
            "Exercise duration.",
            "Form scores.",
            "Identified exercise form errors.",
            "For each set, how long the camera could see you, the average pace and depth of your repetitions, and whether you faced the camera or stood side-on.",
            "For each repetition the camera counted, when in the set it began, how long it took, how far it went, how far it came back, how its pace and steadiness compared with your other repetitions, and how many of the form errors checked in it were not made.",
            "For each set, what moved most when it should have stayed still, and how many repetitions did not go far enough to count.",
            "For each set, the count the camera made beside the count you saved, and whether you counted the rest of the set yourself or the camera stopped counting.",
          ),
          h3("3.7. Nutrition and Meal Information"),
          p("We collect information relating to your nutrition tracking, including:"),
          list(
            "Logged meals and food items.",
            "Food quantities and portion sizes.",
            "Estimated calories and nutritional values.",
            "Custom foods and dishes created by you.",
            "Your meal plans.",
          ),
          h3("3.8. Meal and Food Label Images"),
          p("KWAZO shares your photographs with OpenAI only with your permission. The Application asks you the first time, under the photograph, before it is sent, and asks separately for photographs of meals and food labels and for the photographs described in Section 3.14. You can also give either permission, and withdraw it at any time, under AI Photo Analysis in Settings. Without the permission for meals and food labels, none of those photographs is sent to OpenAI, and you can still log food by barcode, by search, or with your own numbers."),
          p("When you use meal scanning or food-label recognition with that permission, the photographs you submit are transmitted to our server, which sends them to OpenAI for food identification with their location and capture-time metadata removed."),
          p(`The photographs are discarded after processing and are not retained by KWAZO. OpenAI may retain them for up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days to monitor for abuse and does not use them to train its models.`),
          p("The food items identified from these photographs remain available for up to 24 hours so that you can review and save them."),
          h3("3.9. Body Measurements"),
          p("We collect the body information you choose to record in the Application:"),
          list("Body weight.", "Body measurements."),
          p("If you set up Google Health Connect, KWAZO also brings in the weighings that other apps, such as your smart scale's app, have saved there, as described in Section 3.12."),
          h3("3.10. Running and Location Information"),
          p("When you record a run, KWAZO uses your device's location to record:"),
          list(
            "Running routes.",
            "Distances.",
            "Running times.",
            "Your pace along each route, and the elevation gain and elevation profile of the route, calculated from it.",
            "The periods during a run when you are standing still, detected on your device by its motion sensor, so that they are not counted in your route, distance, or moving time. The motion sensor's readings remain on your device and are not transmitted.",
            "Your device's time zone when a run starts, so that each run keeps the local date and time at which it took place.",
          ),
          p("Location is accessed while a run is being recorded and the Application is open, or, with your screen locked or the Application in the background, while a run is being recorded and your device shows that KWAZO is using your location (the active run notification on Android, the location indicator at the top of the screen on iPhone), and while the Running page is open, to show the strength of the GPS signal. That reading remains on your device and is not kept."),
          p("KWAZO does not otherwise collect your location in the background."),
          p("When you record an indoor run, such as on a treadmill, KWAZO does not use your location. Your device counts your steps with its motion sensor during the run, and the counts are sent with the run when you save it. For each indoor run, KWAZO keeps the number of steps, the distance calculated from them and from the height you provided, and, if you enter it, the distance shown by your treadmill. The treadmill distances you enter are used to bring the distance of your later indoor runs closer to your own stride."),
          h3("3.11. Heart Rate From a Heart Rate Monitor"),
          p("If you connect a heart rate monitor, such as a chest strap or a watch that broadcasts heart rate, KWAZO uses your device's Bluetooth to find nearby monitors and to connect to the one you choose. Bluetooth is not used to determine your location."),
          p("While you record a run, the monitor's readings are kept on your device and are sent with the run when you save it. For each run, KWAZO keeps your average and highest heart rate, your heart rate along the route (one value for each of up to 150 points along it, for the heart rate chart), and the time spent in each of five heart rate zones."),
          p("While you do a workout, the readings are handled in the same way, and KWAZO keeps the workout's average and highest heart rate. The readings themselves are not kept after a run or workout is saved."),
          p("Your heart rate zones are calculated from a maximum heart rate: 220 less your age, worked out from your date of birth, or a maximum heart rate you enter yourself, which is kept until you remove it or delete your account."),
          p("The monitor you connect is stored on your device only. On an Android device, if its Bluetooth address changes from time to time, as a watch's may, KWAZO asks your device to pair with it so that the device can find it again. On an iPhone, when the monitor asks to be paired, your iPhone asks you to pair it. The pairing is kept in your device's Bluetooth settings until you remove it there."),
          p("When voice updates are switched on for your runs, your heart rate is announced after each kilometre or mile. The announcements are spoken by your device, and nothing they say is sent to KWAZO."),
          h3("3.12. Google Health Connect and Apple Health"),
          p("If you set up Google Health Connect on an Android device, KWAZO reads the runs that other apps, such as your watch's app, have saved there: for each run, its type, title, start and end time, route, pauses, distance, heart rate, and active calories, and the name of the app that saved it. Your device asks your permission for each kind of information separately, and KWAZO reads only what you allow."),
          p("KWAZO reads Google Health Connect only while the Application is open: the runs of the last 30 days, and the route of a run whose map you request on its page. To find your runs and gym workouts, KWAZO checks the type of each workout saved in Google Health Connect, and passes over every one that is neither a run nor a gym workout without keeping or sending it. KWAZO does not read sleep or any other kind of information from Google Health Connect, and writes nothing to it."),
          p("A run brought in from Google Health Connect is sent to KWAZO and kept in the same way as a run you record, together with the name of the app it came from. A run is not kept if it has no distance or no moving time, if its distance cannot be correct, or if it is the same run as one you already have or have deleted. If you delete a run, whether you recorded it in KWAZO or it came from another app, KWAZO keeps its start and end time until you delete your account, so that the same run is not brought in again from another app. If its calories cannot be correct, they are calculated from its pace instead. The heart rate, distance, and calorie readings themselves are not kept after the run is saved. Whether you have set up Google Health Connect, and which runs have already been brought in, is stored on your device only."),
          p("Google Health Connect may ask you before it shares each run's route, so a run may arrive without its map. On that run's page you can allow KWAZO to read routes in Google Health Connect, or ask your device for that run's route alone. Once you allow it, the route is sent to KWAZO and kept with the run, and the run's distance, moving time, splits, and pace are calculated from it. The route of any other run is read only when you press Show map on its page. If your device has no connection, the route is kept on your device until it is sent."),
          p("If you set up Google Health Connect on an Android device with Android 14 or later, KWAZO also reads the total number of steps for each of the last 30 days. Google Health Connect counts the steps you take with your device and includes the steps that other apps, such as your watch's app, have saved there, counting a step recorded by more than one app only once. KWAZO reads only these daily totals, never the individual step records, and only while the Application is open. Your device asks your permission for Steps separately from runs, and KWAZO reads your steps only if you allow them. Each day's total is sent to KWAZO and kept with your account, one value for each day, together with your device's time zone and the time it was read. The totals last sent are stored on your device only."),
          p("If you set up Google Health Connect, KWAZO also reads the weighings that other apps, such as your smart scale's app, have saved there in the last 30 days: for each weighing, its time, the weight, and the name of the app that saved it. KWAZO reads them only while the Application is open. Your device asks your permission for Weight separately, and KWAZO reads your weighings only if you allow them. Each weighing is sent to KWAZO and kept with your body measurements in the same way as a weight you record yourself, together with the name of the app it came from, and it is used in the same way, including to set and adjust your nutrition plan. A weighing is not kept if its weight is under 20 kg or over 400 kg, if its time is more than a day in the future, or if it is the same weighing as one you already have. If you remove a weighing that came from another app, KWAZO keeps its time and weight until you delete your account, so that the same weighing is not brought in again from that app or another; if you change one, KWAZO also keeps the time and weight the app saved, for the same reason. Which weighings have already been sent is stored on your device only."),
          p("If you set up Google Health Connect, KWAZO also reads the gym workouts that other apps, such as your watch's app, have saved there in the last 30 days: strength training, weightlifting, high-intensity interval training, boot camp, calisthenics, yoga, Pilates, stretching, exercise classes, workouts on an elliptical, a rowing machine, a stair climber, or an exercise bike, and workouts saved without a type. For each, KWAZO reads its type, title, start and end time, pauses, heart rate, and active calories, and the name of the app that saved it, while the Application is open. Each gym workout is sent to KWAZO and kept with your account: its type, title, start and end time, its time without pauses, its active calories, its average and highest heart rate, and the name of the app it came from; the heart rate readings themselves are not kept. It appears in your Calendar and your recent activity, it counts in your workout totals and toward your own goals, and it keeps your training streak, as a gym visit does; it earns no experience points of its own and does not count toward challenges. A gym workout is not kept if it is the same workout as one you already have, whether recorded in KWAZO, as a run, or by another app, and its calories are not kept if they cannot be correct. If you delete a gym workout that came from another app, KWAZO keeps its start and end time until you delete your account, so that the same workout is not brought in again from that app or another. Which workouts have already been sent is stored on your device only."),
          p("The use of information received from Google Health Connect adheres to the Health Connect Permissions policy, including its Limited Use requirements: it is used only to show and calculate your runs, your gym workouts, your steps, and your weight, it is not sold, it is not used for advertising, and it is not shared except as this Policy describes for runs, gym workouts, steps, and weight. You can stop KWAZO from reading Google Health Connect at any time with Disconnect on the Running page, in Runs from a watch or in the Steps box, or in Settings, or in Google Health Connect's own settings. Disconnect stops KWAZO from reading your runs, your gym workouts, your steps, and your weight. Runs, gym workouts, and weighings already brought in remain until you delete them or your account; steps already sent remain until you delete your account."),
          p("If you set up Apple Health on an iPhone, KWAZO reads the runs and gym workouts that other apps, such as your watch's app, have saved there in the last 30 days: for each workout, its type, whether it was saved as indoors, its start and end time, route, pauses, distance, heart rate, and active calories, and the name of the app that saved it. Your iPhone asks your permission for each kind of information separately, and KWAZO reads only what you allow. Apple does not tell apps which kinds you allowed, so a kind you did not allow simply appears to KWAZO as having nothing in it."),
          p("KWAZO reads Apple Health only while the Application is open. To find your runs and gym workouts, KWAZO checks the type of each workout saved in Apple Health, and passes over every one that is neither a run nor a gym workout without keeping or sending it; a ride or a row counts as a gym workout only if it was saved as indoors. A workout recorded by Apple's own apps is sent with the name of the kind of device that recorded it, such as Apple Watch or iPhone, and never with the name you gave your device or its identifier. Runs and gym workouts brought in from Apple Health are checked, sent to KWAZO, and kept in the same way as those brought in from Google Health Connect, as described above. KWAZO does not read sleep or any other kind of information from Apple Health, and writes nothing to it. Whether you have set up Apple Health, and which workouts have already been brought in, is stored on your device only."),
          p("If you set up Apple Health, KWAZO also reads the total number of steps for each of the last 30 days. Apple Health counts the steps you take with your iPhone and includes the steps that other apps, such as your watch's app, have saved there, counting a step recorded by more than one only once. KWAZO reads only these daily totals, never the individual step records. KWAZO also reads the weighings saved in Apple Health in the last 30 days, by other apps, such as your smart scale's app, or by you yourself: for each weighing, its time, the weight, and the name of the app that saved it. A weighing you entered yourself in Apple Health is sent with the name Apple Health. Your iPhone asks your permission for Steps and for Weight separately. Steps and weighings brought in from Apple Health are checked, sent to KWAZO, and kept in the same way as those brought in from Google Health Connect, as described above. The totals last sent, and which weighings have already been sent, are stored on your device only."),
          p("Information received from Apple Health is used only to show and calculate your runs, your gym workouts, your steps, and your weight. It is not sold, it is not used for advertising or marketing, it is not stored in iCloud, and it is not shared except as this Policy describes for runs, gym workouts, steps, and weight. You can stop KWAZO from reading Apple Health at any time with Disconnect on the Running page, in Runs from a watch or in the Steps box, or in Settings. Disconnect stops KWAZO from reading Apple Health for your account on that iPhone; an iPhone app cannot take back the permission you gave it, so to also remove KWAZO's access, turn it off in Apple Health. Runs, gym workouts, and weighings already brought in remain until you delete them or your account; steps already sent remain until you delete your account."),
          h3("3.13. Run Plans"),
          p("If you request a run plan, KWAZO keeps your answers to its questions: whether you currently run, how long you can jog without stopping, the days you can run, and the distance you are aiming for, and, if you provide them, your usual weekly distance, your longest run in the last month, and a recent race time. Your plan is calculated from these answers and from the runs you record, and is not kept."),
          p("If you write your own run plan, KWAZO keeps the run you set for each day of the week. KWAZO also keeps which plan you chose: the suggested plan, your own, or a run plan given to you by a fitness business of which you are a member."),
          p("When a business's run plan is first shown to you, KWAZO keeps that date, because your first week of the plan begins on the following Monday. The date is kept until a different run plan from that business is shown to you, the business deletes the plan, or you delete your account. The business does not see this date."),
          h3("3.14. Business Page and Community Information"),
          p("When you take part in the pages of participating businesses, we collect:"),
          list("Your own photo, if you add one.", "Posts and photographs you publish.", "Comments and reactions.", "Reports you submit.", "Users you block."),
          p("You can add one photo of yourself. The Application cuts it to a small square on your device, without the place and time it was taken, before it is sent. It is shown beside your name to the members and staff of each participating business you belong to, and to nobody else. You can change or remove it at any time, and a business's staff can remove it. Members can report it, and a photo that several members have reported is hidden from that business's members, and stays hidden if you change it, until its staff decide. It stops being shown at a business when you leave that business, and it is deleted when you change it, when you or a business's staff remove it, if your date of birth or a business's member list comes to say you are under 18, or with your account. Of a photo that has been removed KWAZO keeps, until your account is deleted, only the random number it was sent with, so that it is not added again by mistake."),
          p("If your date of birth or a business's member list comes to say you are under 18, the photographs on the posts you published as a member are deleted too, and so is a post that was only photographs or was still waiting for the staff."),
          p("A photo you add of yourself, or to a post you publish as a member, is checked for nudity before any other member can see it. If you have not given the permission for these photographs described in Section 3.8, the photo is not checked and is not added. With it, our server sends the photo to OpenAI without your name or email address, and without the place and time it was taken. OpenAI does not keep it and does not use it to train its models. The check is automatic and can be wrong. If it finds that a photo shows nudity, the photo is not shown and KWAZO does not keep it, unless you ask the staff to check it. KWAZO then keeps it, and the staff of the business where you posted it, or, for a photo of yourself, the staff of each participating business you belong to, can see it and decide whether to allow it or remove it; other members see it only where the staff have allowed it. The photographs a business's staff publish for the business are not checked."),
          h3("3.15. Notification Information"),
          p("To deliver notifications, we collect:"),
          list(
            "Your device's notification token or notification address.",
            "Your notification preferences and which notifications you have switched on or off.",
          ),
          h3("3.16. Records of Acknowledgments and Agreements"),
          p("When you acknowledge or accept a notice, statement, or other agreement in KWAZO, or give or withdraw a permission described in Section 3.8, we keep:"),
          list(
            "The text of the acknowledged statement.",
            "The version of that statement.",
            "The version of the Application.",
            "The date and time of acknowledgment.",
          ),
          p("When you accept KWAZO's Business Terms and Data Processing Agreement on behalf of a fitness business, as its owner, we keep a record that you accepted them, for which business, the version of each document, and the date and time, as that business's record of its agreement with KWAZO. The business's other owners can see who accepted each version and when. When KWAZO publishes a new version of either document, we email the business's owners about it and keep, for that business, when they were emailed, how many owners the email went to, and the day the new version takes effect for it. If the email cannot be sent to one of the owners, we also keep which owner it was, so that we can send it to them again, until it is sent or it is too late to give them the notice our Business Terms promise. We do not keep a copy of the email or the addresses it went to."),
          h3("3.17. Application Usage Information"),
          p("To operate the Services, we collect limited information about your use of the Application:"),
          list(
            "The number of minutes the Application remains open each day.",
            "Your use of meal scanning.",
            "Your use of route planning.",
          ),
          p("The number of minutes is used to understand how the Application is used and to administer the Services. Meal-scanning and route-planning usage is also used to apply the daily limits on those features."),
          h3("3.18. Communications"),
          p("We collect the information you provide when contacting or communicating with KWAZO."),
          h3("3.19. Payments to Fitness Businesses"),
          p("When you pay a fitness business or save a card for it in the Application, you enter your card details in Square's own form, and they are held by Square. KWAZO keeps the card's brand, last four digits, and expiry date, so that you and the business can recognize it, and keeps the memberships and other items you buy from the business, with their payments and receipts, as records of that business (Section 7.6)."),
          h3("3.20. KWAZO Plans and Extra Photo Scans Bought in the Application"),
          p("When you buy a KWAZO plan in the Application, you pay Google Play or the Apple App Store, which handles the payment; KWAZO does not receive your payment card details. RevenueCat records the purchase for KWAZO and tells KWAZO which plan you have. KWAZO keeps the plan, the dates it runs between, whether it will renew, and whether the store has reported a problem with a payment, so that the Application can give you the plan's features. A member of a fitness business that uses KWAZO can also buy extra photo scans in the Application in the same way; KWAZO keeps each purchase (how many scans, when, from which store, and any refund the store reports) and each extra scan used, so that the scans are counted correctly. When you open KWAZO Pro, or the box that sells extra photo scans, in the Application, the Application connects to RevenueCat with an identifier that KWAZO creates for your purchases and uses for nothing else, so that a purchase is recorded as yours, and does so again each time the Application starts on that device; RevenueCat also receives your device's IP address, from which it finds your country. The Application does not send RevenueCat your name, your email address, or identifiers of your device. When your account is permanently deleted, KWAZO asks RevenueCat to delete its record of you."),
        ],
      },
      {
        id: "why",
        heading: "4. Purposes and Legal Bases of Processing",
        blocks: [
          p("KWAZO processes personal information for the purposes below. Where the GDPR, the UK GDPR, or a similar law requires a legal basis, the basis for each purpose is stated with it."),
          h3("4.1. Providing the Services"),
          p("KWAZO processes the information needed to provide the features you request, including personalized fitness and nutrition plans, calculations, workout tracking, nutrition logging, running features, and the features of the fitness businesses you join. This processing is necessary to perform our agreement with you under the KWAZO Terms of Use."),
          h3("4.2. Consent"),
          p("Your health screening answer, your body weight and body measurements, and the heart rate, Google Health Connect, and Apple Health information you choose to share are processed with your consent. You give it by answering the screening question, entering the information, connecting a heart rate monitor, or setting up Google Health Connect or Apple Health."),
          p("Your photographs are shared with OpenAI with your consent, which you give when the Application asks you before the first one is sent."),
          p("You may withdraw your consent at any time by deleting the information, disconnecting the monitor, Google Health Connect, or Apple Health, turning off AI Photo Analysis in Settings, or deleting your account. Withdrawal does not affect processing carried out before it."),
          p("Device permissions, such as location, camera, Bluetooth, and notifications, are requested when you first use a feature that needs them, and you can turn them off at any time in your device's settings."),
          h3("4.3. Security and Prevention of Misuse"),
          p("Based on KWAZO's legitimate interest in keeping the Services secure and available to everyone, we process:"),
          list(
            "Sign-in records and authentication activity.",
            "Automated verification and anti-bot checks.",
            "Daily usage limits.",
            "Logs recording changes made within the Application.",
          ),
          h3("4.4. Compliance with Legal Obligations"),
          p("We process and retain information where necessary to comply with legal requirements, including:"),
          list(
            "Invoices and billing documentation.",
            "Records demonstrating acknowledgment or acceptance of notices and agreements.",
          ),
          h3("4.5. Service Communications"),
          p("We use contact and notification information to send:"),
          list(
            "Sign-in codes, which are necessary to provide the Services.",
            "Messages from participating businesses, which KWAZO sends on the business's behalf.",
            "Notifications, which you can switch off for each kind in the Application's settings or in your device's settings.",
            "Reminders to train or to log a meal, which are sent only if you switch them on.",
          ),
          h3("4.6. Automated Processing"),
          p("Your profile, screening answer, and activity are used automatically to tailor the guidance the Application shows you, for example by applying additional caution. KWAZO does not make decisions based solely on automated processing that produce legal or similarly significant effects for you."),
        ],
      },
      {
        id: "who-else",
        heading: "5. Service Providers and Other Disclosures",
        blocks: [
          h3("5.1. Service Providers"),
          p("KWAZO engages service providers to help operate, deliver, and maintain the Services. Each service provider receives only the information required to perform its function, as shown below, and handles it under its own terms and privacy policy."),
          p("KWAZO uses the following service providers:"),
          {
            kind: "table",
            head: ["Service Provider", "Purpose of Processing", "Information Received"],
            rows: OUTSIDE_SERVICES.map((s) => [s.name, s.forWhat, s.gets]),
          },
          h3("5.2. Hosting and Database Infrastructure"),
          p(
            facts.hosting === null
              ? "KWAZO uses a third-party infrastructure provider to operate its servers and database. The identity of this service provider will be disclosed in this Policy before the official publication of KWAZO."
              : `KWAZO uses a third-party infrastructure provider to operate its servers and database. This service provider is ${facts.hosting.company}, and KWAZO's servers and database are located in ${facts.hosting.place}.`,
          ),
          h3("5.3. International Transfers"),
          p("Certain service providers operate in countries other than your own, including the United States, Australia and Japan. Your personal information may therefore be processed in those countries, and it may be accessed from India, where KWAZO is operated, to operate and support the Services. Wherever it is processed, KWAZO protects it as this Policy describes. Where applicable data protection laws require a safeguard for an international transfer, KWAZO uses a safeguard that those laws recognize, such as the European Commission's Standard Contractual Clauses."),
          h3("5.4. Disclosures Required by Law"),
          p("KWAZO discloses personal information to law enforcement authorities, including the police, or to courts only where such disclosure is required by applicable law."),
          h3("5.5. Transfer of the Business"),
          p("If KWAZO's business is transferred to a successor, including a company established to operate KWAZO, personal information may be transferred to that successor, which will remain bound by this Policy. KWAZO will notify you before your personal information becomes subject to a different privacy policy."),
          h3("5.6. Cards You Share"),
          p("When you share a run, workout, or meal as a card, the Application makes the card on your device, and it goes only where you send it: through your device's share options, or, if you choose Add to Instagram story, to the Instagram application on your device. Instagram then also receives KWAZO's application identifier at Meta, which tells Instagram that the card came from KWAZO. On an iPhone, Instagram takes the card from your device's clipboard, where it stays on that device only, until you return to KWAZO and for no longer than five minutes. KWAZO does not send the card, or the photo you put on it, to its servers. Your last two cards stay in the Application's temporary storage on your device until you make newer ones, sign out, or delete your account, and the Application's copy of the photo is removed when you close the card. Once you send a card, the terms and privacy policy of the application or person that receives it apply to it."),
        ],
      },
      {
        id: "on-your-own",
        heading: "6. Independent Users",
        blocks: [
          p("6.1. When you use KWAZO on your own, without joining a fitness business, the fitness, nutrition, and other information you record remains yours and is used only as this Policy describes."),
          p("6.2. No fitness business is given access to this information because you use KWAZO."),
          p("6.3. If you later join a gym, studio, or other fitness business through KWAZO, the information that becomes available to that business is described in Section 7."),
        ],
      },
      {
        id: "members",
        heading: "7. Members of Participating Fitness Businesses",
        blocks: [
          p("7.1. When you join a gym, fitness studio, or other fitness business through KWAZO, your workout, nutrition, body measurement, and running information remains yours."),
          p("7.2. Before you join, the Application shows you what the business will be able to see. The business is given access only to the categories of information disclosed to you when you join, which are set out below."),
          h3("7.3. Information Available to the Business"),
          p("The business can see:"),
          list(
            "Your name and email address, and your own photo, if you add one.",
            "Workout information, including workout dates, exercises, sets, repetitions, hold times, and exercise duration.",
            "Exercise form scores and identified form faults.",
            "Training streaks and participation in challenges.",
          ),
          h3("7.4. Information Available Only With Your Permission"),
          p("The business can see the following only if you allow it:"),
          list("Meals and nutritional information.", "Body weight and body measurements."),
          h3("7.5. Information Not Available to the Business"),
          p("The business is not given access to:"),
          list("Your recorded running routes.", "Your heart rate from a heart rate monitor.", "Your response to the health-related screening question."),
          h3("7.6. Business Records"),
          p("A participating business may keep records of its relationship with you in KWAZO, including:"),
          list(
            "Membership records, including a cancellation you make in the Application, the reason you select for it, if you select one, and your decision to keep the membership afterwards, if you make one.",
            "Attendance and visit histories.",
            "Bookings.",
            "Payment information.",
            "Notes maintained by the business.",
            "Waivers and agreements signed between you and the business.",
          ),
          p("These records belong to and are controlled by the business, which determines how they are used and remains responsible for them. KWAZO stores and processes them on the business's behalf."),
          h3("7.7. Leaving a Business or Deleting Your Account"),
          p("If you leave a participating business or delete your KWAZO account, the business retains its own records relating to the period during which you were associated with it, subject to the retention terms in Section 10."),
          h3("7.8. Information Visible to Other Members"),
          p("Other members of the business can see your name, your position, and your counts of gym days, workout days, and streaks on its leaderboards, your own photo, if you add one, and the posts and comments you publish on its page. On your profile they can also see how many workouts you have saved, the reps the camera counted, the distance you have run, your training streak in weeks, and the badges you earned for training. They are never shown your food, your weight, your calories, your run maps, or the badges you earned for food or calories."),
          p("You can hide yourself from the business's leaderboards, and hide your training numbers and badges on your profile from its other members, at any time through:"),
          strong("Me â†’ Settings â†’ Hide me"),
        ],
      },
      {
        id: "businesses",
        heading: "8. Business Owners and Staff",
        blocks: [
          h3("8.1. Personal Accounts"),
          p("The personal KWAZO accounts of business owners and staff are subject to the same privacy practices as those of other users."),
          p("A business can enter its registered name and its tax numbers, which are shown on the receipts it gives and in its own payment records. Where a business is run in an individual's own name, these may identify that individual. A receipt keeps the details that were in force on the day it was given."),
          h3("8.2. Personal Information Controlled by a Business"),
          p("Information that a participating business enters or keeps about other individuals remains under the control and responsibility of that business. This includes:"),
          list(
            "Member lists and associated member information.",
            "Information about prospective members and enquiries.",
            "Payment records.",
            "The coaches and other team members a business shows on its website: the name, role, description, and photograph it enters for each. A business shows a person only after confirming that the person agreed to appear there. A team member linked to a staff account is removed from the website as soon as they no longer work for the business or delete their KWAZO account.",
          ),
          p("The business is responsible for obtaining the permissions required from the individuals whose information it collects, imports, or keeps, and KWAZO requires the business to confirm that such permission has been obtained when it imports records or invites individuals to the Application."),
          p("A business may not enter the categories of information that the KWAZO Business Terms prohibit, such as payment card numbers, government identification numbers, or medical records, and member-list imports discard columns that appear to contain them."),
          p("KWAZO processes and stores this information only to provide the Services to the business."),
          p("A business can choose to record the hours its staff work. For each member of staff it does this for, KWAZO records the time of each clock-in and clock-out, whether a time was added later, any hours the business adds, changes, or removes, with the reason given and the person who did so, and who approved the hours. While they work for the business, the member of staff can see their own hours, with those changes and reasons. The business's owners, and the staff an owner gives that permission, can see, approve, correct, and export everybody's. Other staff and members cannot see them. KWAZO does not record where the person is when they clock in or out."),
          p("KWAZO also adds up, for each member of staff, the classes they taught, how many people attended those classes, and the personal training sessions they gave. It records the person who marked each session, and any correction a business makes afterwards to who taught a class or whether it took place. These totals are shown to the same people as staff hours: the member of staff for their own, and the business's owners and the staff an owner gives that permission for everybody's."),
          h3("8.3. Business Activity Logs"),
          p("Changes made by authorized staff in KWAZO are recorded in the Application's change logs, to support the operation, accountability, and security of the Services."),
          h3("8.4. Inactive Business Data"),
          p(`If a business has no paid KWAZO plan and none of its staff signs in to KWAZO for ${String(GYM_GONE_AFTER_MONTHS)} consecutive months, KWAZO may delete the business's member list, its enquiries from prospective members, and its pending staff invitations. KWAZO first notifies the business's owners and the staff who manage its plan or member list by email at least ${String(GYM_GONE_FIRST_NOTICE_DAYS)} days, and again at least ${String(GYM_GONE_LAST_NOTICE_DAYS)} days, before the deletion date; if KWAZO holds no verified email address for any of them, no deletion takes place. Signing in or starting a plan before that date cancels the deletion, and members' own KWAZO accounts are not affected.`),
          h3("8.5. Administrative Access by KWAZO"),
          p("To operate and administer the Services, KWAZO's administration page shows authorized KWAZO personnel only the following limited information about each user:"),
          list(
            "Name.",
            "Email address.",
            "Account registration or sign-up date.",
            "Most recent visit or activity.",
            "Subscription or plan information.",
            "Time spent using the Application.",
            "Meal-scanning and route-planning usage, and the daily limits that apply to them.",
            "The cost to KWAZO of each user's meal scans and route plans.",
            "The number of meals, food labels, runs, workouts, and body measurements saved each day, without their contents.",
            "The businesses they belong to.",
            "Their device's time zone.",
            "Whether KWAZO has blocked the account, with the date, the reason, and KWAZO's own note.",
            "Whether KWAZO has closed a business they own, with the date, the reason, and KWAZO's own note.",
          ),
          p("The administration page does not include the content of what a user records, such as:"),
          list(
            "Responses to health-related screening questions.",
            "Body weight.",
            "Meal information.",
            "Photographs.",
            "Running information.",
            "Workout information.",
            "Heart rate.",
          ),
        ],
      },
      {
        id: "added-by-a-business",
        heading: "9. Individuals Added by a Business",
        blocks: [
          h3("9.1. Business Records"),
          p("A participating business may keep records of individuals who have not registered for or used the Application themselves. These records may include:"),
          list(
            "Name.",
            "Email address.",
            "Phone number.",
            "Membership information.",
            "Date of birth.",
            "Additional custom fields or columns kept by the business, subject to Section 8.2.",
          ),
          p("The business is responsible for the collection, accuracy, management, and use of this information, and KWAZO processes and stores it solely on the business's behalf."),
          h3("9.2. Business Invitations"),
          p("A participating business may use KWAZO to send an email invitation inviting an individual to use the Application."),
          h3("9.3. Business Enquiry Forms"),
          p("When an individual submits an enquiry through a participating business's enquiry form, the following information is sent to that business:"),
          list("Name.", "Email address.", "Phone number.", "The message submitted through the enquiry form.", "The membership or trial the individual asked to join, if any."),
          p("Where a business takes payments through KWAZO, an individual aged 18 or over may also join a membership or pack on its website and pay online. They enter their name, email address, and phone number, confirm the email address with a code sent to it, read and accept the business's agreement where it has one, and pay on Square's own payment page, which may offer card, Apple Pay, Google Pay, and, in the United States, Cash App Pay. KWAZO fills in their confirmed email address on Square's page, so that Square can email them a receipt, and does not receive their card or Cash App details. Once Square confirms the payment, KWAZO adds the individual to the business's member list with the membership, its payment and receipt, and the signed agreement, as records of that business (Section 7.6), marks a matching enquiry as joined, and sends a welcome email with an invitation to the Application to the confirmed email address. While the payment page is open, KWAZO keeps the name, email address, and phone number with the payment, and removes them from it once the payment is recorded or the page closes."),
          p(`When an individual reports a business's website with Report this page, KWAZO receives the reason they choose and anything they write, with the page they reported. KWAZO does not ask who they are, and does not keep their IP address or device with the report. As with every request, their IP address is still recorded in server logs (Section 3.2), checked by the bot-verification service (Section 5.1), and used for one hour to limit how many reports can be sent from one address. KWAZO uses the report to review that website, and deletes it ${String(WEBSITE_REPORT_KEEP_DAYS)} days after it is sent.`),
          p("When an individual opens a business's website, KWAZO adds one to that day's count of visits for that business, by where the visit came from as the website's address says: the business's printed card, its card posted online, the link it shared, or anywhere else. When they send a Join or trial form, or open a payment page to join, KWAZO adds one in the same way to that day's count of people who asked to join. Only these daily numbers are kept, and the business sees them for the last 30 days. KWAZO does not record who visited, and does not keep their IP address or device with the count. So that a page opened again in the same browser tab is not counted twice, the website notes in that tab's storage that the visit was counted, and where it came from, until the tab is closed. As with every request, their IP address is still recorded in server logs (Section 3.2), and it is used for one hour to limit how many visits from one address are counted."),
          h3("9.4. Access, Correction, and Deletion Requests"),
          p("Individuals who wish to access, correct, or delete information that a participating business keeps about them should direct their request to the relevant business. They may also contact KWAZO for assistance."),
          p(emailNow(facts)),
        ],
      },
      {
        id: "how-long",
        heading: "10. Data Retention and Account Deletion",
        blocks: [
          h3("10.1. Retention While Your Account Is Active"),
          p("KWAZO keeps your personal information for as long as your account remains active, unless this Policy states a shorter period. You may delete information, or your account, at any time."),
          h3("10.2. Account Deletion"),
          p("You may delete your account in the Application, under Settings, or on the KWAZO website without the Application, by confirming a code sent to the account's email address."),
          { kind: "links", items: [{ label: "Account Deletion", to: LEGAL_PATHS.deleteAccount }] },
          p("When you request account deletion:"),
          list(
            "You are signed out of the Application immediately.",
            "Your association with all participating businesses is terminated.",
            `The account enters a ${String(ACCOUNT_UNDO_DAYS)}-day deletion period.`,
          ),
          p(`The account is permanently deleted ${String(ACCOUNT_UNDO_DAYS)} days after the deletion request. During this ${String(ACCOUNT_UNDO_DAYS)}-day period, you may restore the account through the account-recovery link sent to you by email.`),
          h3("10.3. Information Retained After Account Deletion"),
          p("After permanent account deletion, KWAZO retains only the categories of information described below, for the periods stated."),
          {
            kind: "table",
            head: ["Category of Retained Information", "Retention Period or Condition"],
            rows: KEPT_AFTER_DELETION.map((k) => [k.what, k.howLong]),
          },
          h3("10.4. Sign-In Codes"),
          p("Sign-in codes, and codes sent to confirm your identity, stop working shortly after they are sent, and are deleted once they are more than two days old, when the next code is requested."),
          h3("10.5. Backup Copies"),
          p(
            `To protect against data loss, KWAZO makes a copy of its database and stored files each night and keeps it with the same hosting provider, in a separate storage location. Each copy is deleted automatically about ${String(BACKUP_KEEP_DAYS)} days after it is made, and any earlier version of a copy about ${String(BACKUP_KEEP_DAYS)} days after that. Information deleted from KWAZO may therefore remain in these copies for up to ${String(BACKUP_MOST_DAYS)} days. The copies are used only to restore the Services after a failure.`,
          ),
        ],
      },
      {
        id: "your-rights",
        heading: "11. Your Privacy Rights",
        blocks: [
          p("Depending on where you live, you have rights over your personal information, including the rights to access, correct, delete, and receive a copy of it, to object to or restrict its processing, and to withdraw your consent. KWAZO offers these rights to every user, wherever they live."),
          h3("11.1. Access and Data Portability"),
          p("You may access and download your personal information, in a structured, machine-readable format (JSON), through:"),
          strong("Me â†’ Settings â†’ Download my data"),
          h3("11.2. Correction"),
          p("You may review and correct your account information through:"),
          strong("Me â†’ Settings"),
          h3("11.3. Deletion"),
          p("You may delete your KWAZO account through:"),
          strong("Me â†’ Settings â†’ Delete account"),
          p("An individual who owns a business that uses KWAZO first makes someone else the owner of each business they own, and can then delete their account."),
          h3("11.4. Objection, Restriction, and Withdrawal of Consent"),
          p("You may contact KWAZO to:"),
          list(
            "Withdraw consent you have given.",
            "Object to the processing of your personal information, or ask KWAZO to restrict it.",
            "Request information about how your personal information is handled.",
            "Raise any other privacy question or concern.",
          ),
          h3("11.5. Nomination"),
          p("Under India's Digital Personal Data Protection Act, you may nominate another individual to exercise your rights in the event of your death or incapacity, by contacting KWAZO."),
          h3("11.6. Making a Request"),
          p(`Requests may be made in the Application, where shown above, or by email to ${support}. To protect your information, KWAZO may ask you to confirm a request from the email address on your account. KWAZO will respond within one month, and will not treat you differently for exercising your rights.`),
          h3("11.7. Complaints"),
          p("You may also submit a complaint to the data protection or privacy authority responsible for your country or place of residence."),
        ],
      },
      {
        id: "age",
        heading: "12. Age Requirements",
        blocks: [
          p("12.1. KWAZO is intended for individuals aged 16 or older. In India, and in any other country whose law requires a person to be older to use KWAZO without a parent's verified consent, or whose law KWAZO has not yet reviewed, you must be 18 or older. KWAZO is never offered to anyone under 13."),
          p("12.2. When you first open the Application, KWAZO asks for your date of birth, and it checks the date again whenever you change it in Settings. If you are under the age that applies where you are, your account is deleted at once and KWAZO keeps none of your information. If KWAZO otherwise learns that an account belongs to someone under that age, the account and its information are deleted."),
          p("12.3. If you are 16 or 17, a parent or guardian must agree to these Terms of Use and this Privacy Policy, and you should check with them, and with a doctor, before you start. While you are under 18: KWAZO never sets a calorie deficit or a weight-loss target for you; you are not shown on a business's leaderboards unless you choose to be; you cannot add a photo of yourself, or photos to the posts on a business's page; KWAZO does not send you marketing messages, and does not sell your information or use it for advertising; and, in the Application, a parent or guardian signs a business's waiver and membership agreement for you. You are treated as under 18 if your date of birth, or the date of birth on the member list of a business you belong to, says so."),
          p(
            facts.supportEmail === null
              ? "12.4. A parent or guardian who believes that a child under the age that applies has a KWAZO account, or who wants their child's account deleted, can write to KWAZO, and KWAZO will delete the account."
              : `12.4. A parent or guardian who believes that a child under the age that applies has a KWAZO account, or who wants their child's account deleted, can write to ${facts.supportEmail}, and KWAZO will delete the account.`,
          ),
          p("12.5. A participating business may keep records of members who do not use the Application, such as a junior member under 16 and an agreement signed by their parent or guardian. The business is responsible for those records and for obtaining any consent that applicable laws require."),
        ],
      },
      {
        id: "security",
        heading: "13. Information Security",
        blocks: [
          p("13.1. KWAZO protects personal information with technical and organizational measures appropriate to the risk, including:"),
          list(
            "Encryption in transit: information sent to and from the Services is encrypted using HTTPS (TLS).",
            "Encryption at rest: KWAZO's database and stored files are kept on an encrypted disk.",
            "Backups: copies are made each night and kept in a separate storage location, as described in Section 10.5.",
            "Network security: firewalls restrict access to KWAZO's servers to the connections required to provide the Services, and administrative access requires authentication with a cryptographic key.",
            "Sign-in: sign-in codes expire shortly after they are sent, can be used only once, and are stored only in hashed form, a non-reversible form from which the original code cannot be read back; sign-in attempts are rate-limited.",
            `Sessions: on the website, your sign-in is kept in httpOnly cookies, and a sign-in made with "Shared computer" selected ends after ${String(SHARED_COMPUTER_RULES.idleMinutes)} minutes without use; in the Application, your device's secure storage keeps your sign-in information.`,
            "New sign-ins: when your account is signed in on a browser or device it has not used before, KWAZO emails you, and that email lets you sign your account out on all devices.",
            "Separation of business records: each request for a business's records is verified against that business and the role of the signed-in person, so that no business can access another business's records.",
            "Payment cards: card details are collected and held by Square. Full payment card numbers are not received or stored by KWAZO.",
            "Error reports: personal information is removed from error reports before they are sent to KWAZO's error-monitoring provider.",
            "Personnel: access to KWAZO's production systems is restricted to those who operate KWAZO, who access personal information only where necessary to operate, secure, or support the Services.",
          ),
          p("13.2. If a security breach affects your personal information, KWAZO will notify you and the relevant authorities as applicable laws require."),
          p("13.3. KWAZO reviews these measures as the Services evolve and will not materially reduce the overall level of protection they provide."),
        ],
      },
      {
        id: "laws",
        heading: "14. Applicable Laws and Regional Information",
        blocks: [
          h3("14.1. Data Protection Laws"),
          p("KWAZO complies with the privacy and data protection laws that apply to its users, including, where applicable:"),
          list(
            "India: the Digital Personal Data Protection Act, 2023.",
            "European Union: the General Data Protection Regulation (GDPR).",
            "United Kingdom: the United Kingdom General Data Protection Regulation (UK GDPR).",
            "Canada: the Personal Information Protection and Electronic Documents Act (PIPEDA).",
            "California, United States: the California Consumer Privacy Act, as amended.",
          ),
          h3("14.2. Roles in the Processing of Personal Information"),
          p("Where the applicable law recognizes these roles, KWAZO acts as:"),
          list(
            "A Data Fiduciary or Data Controller for the personal information processed for its own Application and individual users.",
            "A Data Processor for the personal information that participating businesses keep and control through KWAZO.",
          ),
          h3("14.3. California"),
          p("KWAZO does not sell or share personal information, as those terms are defined in the California Consumer Privacy Act, and does not use or disclose sensitive personal information for purposes other than those the Act permits. California residents may exercise the rights described in Section 11."),
          h3("14.4. Cookies and Browser Storage"),
          p(`The KWAZO website uses cookies only to ${cookies.slice(0, -1).join(", to ")}, and to ${cookies[cookies.length - 1] ?? ""}. It does not use advertising or analytics cookies.`),
          p("The website also keeps information in your browser's storage so that its pages work as you left them, such as your recent searches, the menu sections you have folded, the notices you have closed, and the page to return to after signing in. Cloudflare's verification check, where shown, is provided by Cloudflare as described in Section 5."),
          h3("14.5. Do Not Track Signals"),
          p("KWAZO does not track users across other websites, so a browser's \"Do Not Track\" signal does not change how your visit is handled."),
          h3("14.6. Washington State Consumer Health Data"),
          p("Individuals residing in Washington State may refer to KWAZO's Washington Consumer Health Data Privacy Policy for additional information about the handling of consumer health data."),
          { kind: "links", items: [{ label: "Washington Consumer Health Data Privacy Policy", to: LEGAL_PATHS.washington }] },
        ],
      },
      {
        id: "changes",
        heading: "15. Changes to This Privacy Policy",
        blocks: [
          p("15.1. KWAZO may update this Policy as the Application and the Services evolve."),
          p("15.2. When this Policy is updated, the \"Last updated\" date at the beginning of this Policy is revised."),
          p("15.3. Where a change materially affects users, KWAZO will notify users by email or through the Application before the change takes effect."),
        ],
      },
      {
        id: "contact",
        heading: "16. Contact Information",
        blocks: [
          p(`16.1. KWAZO is provided by ${KWAZO_PARTY}.`),
          p(`16.2. Questions, requests, or complaints about this Policy or about how KWAZO handles personal information may be sent to ${support}.`),
          p(`16.3. Under India's Digital Personal Data Protection Act, the person who answers questions about the processing of personal information on KWAZO's behalf is ${LEGAL_OWNER}, who may be contacted at ${support}.`),
        ],
      },
    ],
  };
}

export function termsOfUse(facts: LegalFacts = LEGAL_FACTS): LegalDocument {
  const support = supportAt(facts);
  return {
    title: "Terms of Use",
    lead: [
      `These Terms of Use ("Terms") form a legally binding agreement between you ("you") and ${KWAZO_IS}, and govern your use of the KWAZO mobile application (the "Application"), the KWAZO website, and related services (together, the "Services").`,
      "By creating an account or using the Services, you agree to these Terms. The KWAZO Privacy Policy explains how KWAZO handles your personal information.",
    ],
    sections: [
      {
        id: "commitments",
        heading: "1. The Services and KWAZO's Commitments",
        blocks: [
          p("1.1. The Services. KWAZO provides fitness and nutrition features, including workouts with camera-based repetition counting and form feedback, meal logging and meal scanning, running, and training and meal plans, and connects members with the gyms and other fitness businesses that use KWAZO."),
          p("1.2. Your information. You retain ownership of the content you create and the information you record, and KWAZO handles your personal information as the Privacy Policy describes. KWAZO does not sell your personal information and does not display advertisements."),
          p("1.3. Your control. You may download a copy of your information at any time, as the Privacy Policy describes, and delete your account at any time, as described in Section 10."),
          p("1.4. Notice. KWAZO will notify you before a material change to these Terms takes effect, as described in Section 11, and will explain the reason if it suspends or terminates your account, as described in Section 10."),
        ],
      },
      {
        id: "eligibility",
        heading: "2. Eligibility and Accounts",
        blocks: [
          p("2.1. You must be at least 16 years of age to create an account or use KWAZO, or at least 18 where the Privacy Policy, Section 12, says so. If you are under 18, you confirm that your parent or guardian has read and agreed to these Terms on your behalf."),
          p("2.2. Each account is for use by a single person. You are responsible for keeping access to your account secure, including access to the email account and device you use to sign in, and for all activities conducted through your account."),
          p("2.3. You agree to provide accurate, truthful, and complete information when registering for and using KWAZO. Accurate information is necessary for the Application to generate recommendations, calculations, and other results appropriate to your circumstances."),
        ],
      },
      {
        id: "health-disclaimer",
        heading: "3. Health and Medical Disclaimer",
        blocks: [
          p("3.1. KWAZO is intended for individuals aged 16 years or older (18 or older where the Privacy Policy, Section 12, says so) and provides fitness, workout, exercise, and nutrition-related guidance designed to support users in achieving their health and fitness objectives. If you are under 18, check with a parent or guardian, and with a doctor, before you start."),
          p("3.2. All information, recommendations, and guidance provided through KWAZO are intended for general fitness and informational purposes only and must not be considered a substitute for professional medical advice, diagnosis, or treatment."),
          p("3.3. If you have an existing medical condition, physical injury, are pregnant, take any medication, or have any specific health-related concerns, you should consult a qualified healthcare professional before making significant modifications to your exercise routine, physical activity, or dietary habits. You should follow the advice and recommendations provided by such professionals."),
          p("3.4. KWAZO is not a medical device and is not intended to diagnose, treat, or prevent any medical condition or disease."),
          p("3.5. If you think you may be experiencing a medical emergency, stop exercising and contact your local emergency services immediately."),
          p("3.6. Your answers to the health question in setup only make KWAZO more careful in what it suggests. They are not a diagnosis and not medical advice."),
          p("3.7. The daily calories, protein, carbohydrates, and fat, the weekly pace, and the training plan KWAZO suggests are general guidance, not medical advice. Check them with a doctor or another qualified professional before you follow them, and follow their advice."),
          p("3.8. By pressing Agree and continue when you start using KWAZO, you agree to this Section, including Sections 3.6 and 3.7, for every screen of the Application."),
        ],
      },
      {
        id: "estimates",
        heading: "4. Fitness Figures and Training Safely",
        blocks: [
          p("4.1. KWAZO calculates calories, nutritional values, meal scans, exercise repetition counts, exercise form scores, distances, and other fitness figures to help you understand and track your progress."),
          p("4.2. These figures are estimates and may differ from actual values. Meal scans are produced by automated image recognition and should be checked before you save them. Use these figures as a guide alongside your own judgment."),
          p("4.3. If you have a food allergy or a specific dietary requirement, check food labels and ingredients before eating."),
          p("4.4. Train at a pace that suits your fitness level, and pause or stop if you feel pain, dizziness, or shortness of breath."),
          p("4.5. When running or training outdoors, stay aware of traffic, other people, and your surroundings."),
        ],
      },
      {
        id: "payments",
        heading: "5. Subscriptions and Payments",
        blocks: [
          p("5.1. KWAZO may offer certain features that require a paid subscription or plan."),
          p("5.2. Where payment is required, the applicable price will be displayed to you before the purchase is completed."),
          p("5.3. Subscriptions or plans purchased through Google Play or the Apple App Store are subject to the respective platform's terms and conditions, including its provisions on billing, cancellation, and refunds."),
          p("5.4. Payments you make to a fitness business through KWAZO are processed by Square for that business and are subject to the business's own prices, terms, and refund policy, as described in Section 6."),
        ],
      },
      {
        id: "members",
        heading: "6. Memberships and Services Provided by Fitness Businesses",
        blocks: [
          p("6.1. Gyms, fitness studios, and other fitness businesses may use KWAZO to manage memberships, classes, payments, and business pages."),
          p("6.2. Any products, memberships, classes, training sessions, or other services offered or sold by a participating business are provided by that business and not by KWAZO."),
          p("6.3. The prices, policies, membership conditions, waivers, agreements, and other terms that apply to those products or services are established between you and the relevant business."),
          p("6.4. Each participating business is responsible for its products, services, classes, trainers, facilities, and premises, and for performing its obligations to its members and customers."),
          p("6.5. KWAZO provides the software platform through which businesses manage these activities, and is not responsible for the products or services that participating businesses provide independently."),
        ],
      },
      {
        id: "businesses",
        heading: "7. Responsibilities of Business Owners and Staff",
        blocks: [
          p("7.1. A business that uses KWAZO must have the necessary authorization or lawful basis to collect, add, store, and maintain the personal information of the individuals it adds to KWAZO."),
          p("7.2. A business may send emails or other permitted communications only to individuals it is legally authorized to contact."),
          p("7.3. Each business is responsible for its pricing, terms and conditions, waivers, and refund policies, and for complying with the laws and regulations that apply where it operates."),
          p("7.4. Staff given access to a business account act on behalf of the respective business. The business is responsible for assigning and managing staff permissions so that each staff member has only the access needed for their responsibilities."),
          p("7.5. A business that uses KWAZO to manage its members also agrees to the KWAZO Business Terms and the Data Processing Agreement, which set out the services KWAZO provides to that business and how KWAZO protects the personal data it processes on the business's behalf."),
          { kind: "links", items: [
            { label: "Business Terms", to: LEGAL_PATHS.businessTerms },
            { label: "Data Processing Agreement", to: LEGAL_PATHS.dataAgreement },
          ] },
        ],
      },
      {
        id: "content",
        heading: "8. Your Content and Community Standards",
        blocks: [
          p("8.1. You retain ownership of the content you create, submit, upload, or publish through KWAZO."),
          p("8.2. By publishing content through the Application, you permit KWAZO to display it to the individuals or groups for whom it is intended to be visible in the Application, including members of a business where applicable."),
          p("8.3. You must not submit, upload, publish, or distribute content that:"),
          list(
            "Violates any applicable law or regulation.",
            "Contains hateful, threatening, sexually explicit, or violent material.",
            "Discloses another individual's private or personal information without their authorization.",
            "Constitutes spam or unsolicited promotional material.",
            "Impersonates another person or misrepresents anyone's identity.",
          ),
          p("8.4. KWAZO and participating businesses may remove content that violates these Terms."),
          p("8.5. You may report inappropriate content, or block other users, through the reporting and blocking features in the Application."),
        ],
      },
      {
        id: "acceptable-use",
        heading: "9. License, Acceptable Use, and Intellectual Property",
        blocks: [
          p("9.1. License. Subject to these Terms, KWAZO grants you a personal, non-exclusive, non-transferable, revocable license to use the Services for your own fitness and nutrition purposes and, if you are a business owner or staff member, for the business you work for."),
          p("9.2. Acceptable use. You agree to use KWAZO only for lawful purposes and in accordance with these Terms. You must not:"),
          list(
            "Disrupt, damage, interfere with, or place an excessive load on the Application, its systems, or its services.",
            "Copy, extract, or reproduce the Application's content in bulk.",
            "Circumvent, bypass, or interfere with any technical restrictions, usage limits, security measures, or verification mechanisms implemented by KWAZO.",
            "Reverse engineer, decompile, disassemble, or otherwise attempt to examine or reconstruct the Application's underlying software, except as applicable law permits.",
            "Access or use another individual's account without authorization.",
          ),
          p("9.3. Intellectual property. KWAZO and its licensors own all intellectual property rights in the Services, including the software, visual design, written content, and exercise materials. Except for the license in Section 9.1, these Terms grant you no rights in them."),
          p("9.4. Services provided by others. Some features rely on services provided by others, such as Google Play, the Apple App Store, Google Sign-In, Sign in with Apple, Google Health Connect, Apple Health, and Square. Your use of those services is also governed by their own terms."),
        ],
      },
      {
        id: "ending",
        heading: "10. Account Deletion, Suspension, and Termination",
        blocks: [
          p("10.1. You may delete your account at any time, in the Application through Me â†’ Settings â†’ Delete account, or on the KWAZO website. If you own a business that uses KWAZO, you first make someone else the owner of each business you own. Your information is then handled as Section 10 of the Privacy Policy describes."),
          p("10.2. KWAZO may suspend (block) or terminate an account that materially violates these Terms, or where applicable law requires it. While an account is blocked, its user cannot sign in, and its posts, comments, photo, and leaderboard entries are not shown to other members. What its user posted for a business as its staff belongs to that business and stays, without the user's name. Nothing in the account is deleted because it is blocked, and its user may still delete it on the KWAZO website."),
          p("10.3. Where an account is suspended or terminated for a violation, KWAZO will provide the affected user with an explanation of the reason for that action, except where applicable law prohibits it."),
          p("10.4. Sections 3, 8.1, 9.3, 12, 13, and 14 survive the deletion or termination of an account."),
        ],
      },
      {
        id: "changes",
        heading: "11. Changes to the Services and These Terms",
        blocks: [
          p("11.1. KWAZO is an evolving software platform, and its features may be introduced, modified, updated, or discontinued as part of its ongoing development."),
          p("11.2. KWAZO may update these Terms from time to time."),
          p("11.3. When these Terms are updated, the \"Last updated\" date at the beginning of these Terms is revised."),
          p("11.4. Where a change materially affects users, KWAZO will notify users by email or through the Application before the change takes effect."),
          p("11.5. If you do not agree to an updated version, you may stop using the Services and delete your account before it takes effect. If you continue to use the Services after that date, the updated Terms apply to you."),
          p("11.6. If KWAZO decides to discontinue the Services as a whole, it will notify users at least 30 days in advance, so that they can download their information before the Services end."),
        ],
      },
      {
        id: "liability",
        heading: "12. Disclaimer of Warranties and Limitation of Liability",
        blocks: [
          p("12.1. KWAZO works to keep the Services reliable, accurate, and available. As with any online service, there may be interruptions, updates, or errors, and the Services are therefore provided on an \"as is\" and \"as available\" basis, to the extent permitted by applicable law."),
          p("12.2. To the maximum extent permitted by applicable law, KWAZO is not liable for indirect or consequential losses or damages arising from or relating to the use of the Services."),
          p("12.3. KWAZO is not responsible for the conduct, products, services, or transactions of the independently operated businesses that use the Services."),
          p("12.4. To the maximum extent permitted by applicable law, KWAZO's total aggregate liability to any user arising from or relating to the Services or these Terms will not exceed the greater of:"),
          list(
            "The total amount paid by that user directly to KWAZO during the 12 months immediately preceding the event giving rise to the claim; or",
            "USD 100 (one hundred United States dollars).",
          ),
          p("12.5. Nothing in these Terms excludes or limits any liability that cannot lawfully be excluded or limited, including liability for death or personal injury resulting from negligence, or liability arising from fraud."),
          p("12.6. Nothing in these Terms excludes, restricts, or diminishes any mandatory rights or protections available to users under the consumer protection laws of their respective countries."),
        ],
      },
      {
        id: "law",
        heading: "13. Governing Law and Jurisdiction",
        blocks: [
          p("13.1. These Terms shall be governed by and interpreted in accordance with the laws of India."),
          p("13.2. Any dispute arising from or relating to these Terms or the use of KWAZO shall be subject to the jurisdiction of the courts of India."),
          p("13.3. Notwithstanding the foregoing, where the applicable laws of a user's country grant that user the right to initiate legal proceedings before the courts of their own jurisdiction, nothing in these Terms shall restrict or remove that right."),
        ],
      },
      {
        id: "general",
        heading: "14. General Terms",
        blocks: [
          p("14.1. Entire agreement. These Terms, together with the documents they refer to, form the entire agreement between you and KWAZO regarding the Services."),
          p("14.2. Assignment. You may not transfer your account or these Terms to anyone else. KWAZO may assign these Terms, upon notice to you, to a successor in connection with a merger, reorganization, or sale of its business, or to a company established to operate KWAZO."),
          p(`14.3. Notices. KWAZO gives notices under these Terms by email to the address on your account or through the Application. You may give notice to KWAZO at ${support}.`),
          p("14.4. Severability and waiver. If any provision of these Terms is held unenforceable, the remaining provisions remain in full force. A failure to enforce a provision is not a waiver of it."),
          p("14.5. Events beyond reasonable control. Neither you nor KWAZO is liable for a delay or failure to perform caused by events beyond reasonable control."),
        ],
      },
      {
        id: "contact",
        heading: "15. Who We Are and Contact Information",
        blocks: [
          p(`15.1. "KWAZO," "we," "us," and "our" in these Terms mean ${KWAZO_PARTY}.`),
          p(`15.2. Questions about these Terms or the Services may be sent to ${support}.`),
          p(`15.3. Complaints about content on KWAZO, including a website a fitness business publishes through KWAZO, may be sent to ${LEGAL_OWNER}, who handles complaints for KWAZO, at ${support}, or made with Report this page on that website. KWAZO acknowledges a complaint within 24 hours and resolves it within 15 days.`),
        ],
      },
    ],
  };
}

/** Washington State's My Health My Data Act (RCW 19.373.020) asks for this page, with its own link.
 *  Cal AI, MacroFactor, Strava and MyFitnessPal publish one (read 2026-11-08). */
export function washingtonHealthDataPolicy(facts: LegalFacts = LEGAL_FACTS): LegalDocument {
  const support = supportAt(facts);
  return {
    title: "Washington Consumer Health Data Privacy Policy",
    lead: [
      `This Washington Consumer Health Data Privacy Policy ("Policy") supplements the KWAZO Privacy Policy and describes how ${KWAZO_IS}, collects, uses, shares, and protects consumer health data, as defined in Washington State's My Health My Data Act.`,
      "This Policy applies to individuals in Washington State who use the KWAZO Application, including members of fitness businesses, and to the information that the Act classifies as consumer health data. It should be read together with the KWAZO Privacy Policy.",
    ],
    sections: [
      {
        id: "commitments",
        heading: "1. Our Commitments",
        blocks: [
          p("1.1. KWAZO does not sell consumer health data."),
          p("1.2. KWAZO collects consumer health data only to provide the features you request, and shares it only with the service providers listed in Section 4.2 and, after you choose to join it, with a fitness business and on its leaderboards, as described in Section 4.3."),
          p("1.3. KWAZO does not use consumer health data for advertising and does not track you across other companies' applications or websites."),
          p("1.4. Camera-based exercise analysis is performed on your device. No video footage is recorded, and no video is transmitted from your device to KWAZO or any third party."),
          p("1.5. You may confirm, access, and delete your consumer health data and withdraw your consent at any time, as described in Section 5, and appeal a decision about your request, as described in Section 6."),
        ],
      },
      {
        id: "collected",
        heading: "2. Categories of Consumer Health Data Collected and Purposes of Processing",
        blocks: [
          p("KWAZO collects the following categories of consumer health data for the purposes stated:"),
          h3("2.1. Health-Related Screening Information"),
          p("Your answer to the Application's health-related screening question, including whether a qualified healthcare professional has provided clearance for physical activity. It is used to apply additional caution and to provide more appropriate fitness guidance."),
          h3("2.2. Body Weight and Measurements"),
          p("The body weight and body measurements you choose to record in the Application, and, if you set up Google Health Connect or Apple Health, the weighings brought in from it. They are used to show your fitness progress and to set and adjust your personalized fitness and nutrition plans."),
          h3("2.3. Nutrition and Dietary Information"),
          p("The meals you record, including food items, calories, and nutritional information. It is used to calculate and track your intake against your nutrition plan."),
          h3("2.4. Exercise and Physical Activity Information"),
          p("Information about your workouts, exercise form scores, and runs, including:"),
          list(
            "The steps counted on an indoor run and the distance shown by a treadmill.",
            "For a run recorded with a heart rate monitor, its average and highest heart rate, its heart rate along the route, and the time spent in each heart rate zone.",
            "For a workout done with a heart rate monitor, its average and highest heart rate.",
            "The maximum heart rate you enter for your heart rate zones.",
            "Runs brought in from Google Health Connect, with the name of the app each came from.",
            "Gym workouts brought in from Google Health Connect, with their type, time, calories, average and highest heart rate, and the name of the app each came from.",
            "The total number of steps for each day read from Google Health Connect or Apple Health.",
            "Runs and gym workouts brought in from Apple Health, kept in the same way as those from Google Health Connect, with the name of the app or the kind of device each came from.",
          ),
          p("It is used to track your physical activity, calculate training measures, and show your fitness progress."),
          h3("2.5. Derived Fitness and Nutrition Information"),
          p("Information that KWAZO calculates from the data above, including personalized calorie and protein targets. It is used to provide the Application's fitness and nutrition planning features."),
        ],
      },
      {
        id: "sources",
        heading: "3. Sources of Consumer Health Data",
        blocks: [
          p("3.1. KWAZO collects consumer health data directly from the information you provide in the Application."),
          p("3.2. Certain information is also generated by your mobile device while you use the relevant features of KWAZO:"),
          list(
            "Camera-Based Exercise Results: exercise measurements generated by camera-based analysis, including repetition counts and exercise form scores. Camera processing occurs locally on your device. No video footage is recorded, and no video is transmitted from your device to KWAZO or any third party.",
            "Running and Location Information: your device's location, collected while you record a running session in the Application.",
            "Steps: counted by your device's motion sensor while you record an indoor run, such as on a treadmill. For each indoor run, only its number of steps, the distance calculated from them and, if you enter it, the distance shown by your treadmill are kept.",
            "Heart Rate: readings from a heart rate monitor you connect through your device's Bluetooth, while you record a run or do a workout. For each run, only its average and highest heart rate, its heart rate along the route, and its time in each heart rate zone are kept; for each workout, only its average and highest heart rate.",
            "Google Health Connect: if you set it up on an Android device, the runs of the last 30 days that other apps, such as your watch's app, saved in Google Health Connect, with each run's route, pauses, distance, heart rate, and active calories, and the name of the app that saved it. Each run is kept in the same way as a run you record; the heart rate, distance, and calorie readings themselves are not kept. On Android 14 or later, if you allow Steps, the total number of steps for each of the last 30 days, which is kept for each day. If you allow Weight, the weighings of the last 30 days that other apps, such as your smart scale's app, saved there, each kept with your body measurements with the name of the app that saved it. The gym workouts of the last 30 days that other apps saved there, each kept with its type, time, calories, average and highest heart rate, and the name of the app that saved it; the heart rate readings themselves are not kept.",
            "Apple Health: if you set it up on an iPhone, the runs and gym workouts of the last 30 days that other apps, such as your watch's app, saved in Apple Health, with each one's route, pauses, distance, heart rate, and active calories, and the name of the app or the kind of device that saved it. Each is kept in the same way as a run or gym workout brought in from Google Health Connect; the heart rate, distance, and calorie readings themselves are not kept. If you allow Steps, the total number of steps for each of the last 30 days, which is kept for each day. If you allow Weight, the weighings of the last 30 days that other apps, such as your smart scale's app, or you yourself, saved there, each kept with your body measurements with the name of the app that saved it.",
          ),
        ],
      },
      {
        id: "shared",
        heading: "4. Sharing of Consumer Health Data",
        blocks: [
          h3("4.1. No Sale"),
          p("KWAZO does not sell consumer health data."),
          h3("4.2. Service Providers"),
          p("KWAZO shares consumer health data only with the service providers that operate and deliver its Services, as follows:"),
          list(
            facts.hosting === null
              ? "Hosting Infrastructure Provider: the company that hosts KWAZO's servers and supports the operation of the Application."
              : `Hosting Infrastructure Provider: ${facts.hosting.company}, responsible for hosting KWAZO's servers and supporting the operation of the Application.`,
            `OpenAI: processes submitted meal and food-label photographs, and the foods identified from them, to identify food. A photograph is sent to it only with your permission, which you can withdraw at any time in Settings. OpenAI may retain them for up to ${String(OPENAI_ABUSE_KEEP_DAYS)} days to monitor for abuse and does not use them to train its models.`,
            "Google Firebase: delivers the Application's notifications, which may contain information about your workouts, training, meals, or payments you make in the Application.",
            "Apple Push Notification service: delivers the same notifications to iPhones.",
            "OpenFreeMap: provides the maps in the mobile Application, including while a run is recorded, and receives your IP address and the map area around you.",
          ),
          p("The other service providers named in the KWAZO Privacy Policy do not receive consumer health data."),
          h3("4.3. Participating Fitness Businesses"),
          p("Where you are a member of a gym, fitness studio, or other fitness business that uses KWAZO, the following consumer health data is shared with that business once you choose to join it, after the Application has shown you what the business will be able to see:"),
          list("Workout information.", "Exercise form scores.", "Training streaks and participation in challenges."),
          p("The following is shared with the business only with your permission:"),
          list("Meals and nutritional information.", "Body weight.", "Body measurements."),
          p("Other members of the business can see your name, your position, and your counts of gym days, workout days, and streaks on its leaderboards, and on your profile your counts of workouts, reps the camera counted, distance run, your training streak in weeks, and the badges you earned for training, unless you hide yourself through Me â†’ Settings â†’ Hide me."),
          h3("4.4. Cards You Share"),
          p("When you share a run, workout, or meal as a card, any consumer health data on it, such as calories or heart rate, goes from your device only to the application or person you choose; KWAZO does not send it. If you choose Add to Instagram story, Instagram also receives KWAZO's application identifier at Meta, which tells Instagram that the card came from KWAZO. On an iPhone, Instagram takes the card from your device's clipboard, where it stays on that device only, until you return to KWAZO and for no longer than five minutes. Your last two cards stay in the Application's temporary storage on your device until you make newer ones, sign out, or delete your account."),
        ],
      },
      {
        id: "rights",
        heading: "5. Your Rights Under Washington Law",
        blocks: [
          p("Individuals covered by this Policy may exercise the following rights concerning their consumer health data, as provided by Washington law."),
          h3("5.1. Right to Confirm"),
          p("You may confirm whether KWAZO collects, shares, or holds consumer health data about you, and request a list of the third parties with which it has been shared, together with a way to contact them."),
          h3("5.2. Right to Access"),
          p("You may request access to the consumer health data that KWAZO holds about you. You may also access and download your personal information in the Application through:"),
          strong("Me â†’ Settings â†’ Download my data"),
          h3("5.3. Right to Deletion"),
          p("You may request the deletion of your consumer health data, or delete your account in the Application through:"),
          strong("Me â†’ Settings â†’ Delete account"),
          p(`Deleted data is removed as Section 10 of the KWAZO Privacy Policy describes, and is removed from backup copies within ${String(BACKUP_MOST_DAYS)} days of its removal from KWAZO's database.`),
          h3("5.4. Right to Withdraw Consent"),
          p("You may withdraw consent you have given to the collection, use, or sharing of your consumer health data."),
          h3("5.5. Making a Request"),
          p(`Requests to confirm, access, or delete consumer health data, or to withdraw consent, may be sent to KWAZO by email. ${emailNow(facts)} To protect your information, KWAZO may ask you to confirm a request from the email address on your account, and will respond within one month.`),
        ],
      },
      {
        id: "appeals",
        heading: "6. Appeals and Complaints",
        blocks: [
          p("6.1. If KWAZO declines to act on a request described in this Policy, you may appeal the decision by sending a further written request to KWAZO."),
          p("6.2. An appeal may be sent to the contact email address given in this Policy."),
          p("6.3. KWAZO will respond to an appeal in writing within 45 days of receiving it, with an explanation of its decision."),
          p("6.4. If you are not satisfied with KWAZO's response to your appeal, you may contact the Washington State Attorney General to submit a complaint."),
        ],
      },
      {
        id: "contact",
        heading: "7. Contact Information",
        blocks: [
          p(`7.1. KWAZO is provided by ${KWAZO_PARTY}.`),
          p(`7.2. Questions, requests, or appeals concerning this Policy or the processing of consumer health data may be sent to ${support}.`),
        ],
      },
    ],
  };
}

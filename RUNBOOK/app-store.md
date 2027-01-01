# The App Store: KWAZO for iPhone (`com.kwazo.app`)

ROADMAP Stage 5 item 41 (the iPhone version); 41i made this. How the iPhone app reaches Apple with no Mac and no iPhone,
and what must change with the app. Why it is done this way: `rulings/2026-12-05-iphone-plan.md`,
`rulings/2026-12-10-41i.md`. Secrets are named by where they live, never by value.

| What | Where |
|---|---|
| Apple's account | Kd's Apple Developer Program membership, Individual (renews 8 Dec each year; `RUNBOOK/apple-developer-account.md`) |
| App | KWAZO · `com.kwazo.app`, Android's id (can never change once in App Store Connect) · version from `STORE.version` in `apps/mobile/app.config.ts` |
| Expo's project | `@dhyanathepro/ai-home-gym` on expo.dev, Kd's Expo account (`EXPO_PROJECT` in `app.config.ts`) |
| Signing | Expo keeps KWAZO's Apple distribution certificate and its App Store profile, which it makes with the key below |
| The key | KWAZO's App Store Connect key, a team key with Admin access named "Expo KWAZO": `~/.kwazo/AuthKey_<Key ID>.p8` with `app-store-connect.json` beside it (the Key ID, Issuer ID, Team ID and team type, none secret); a copy in Kd's Google Drive. Expo's tool signs in to Apple with it, never with Kd's password. Never in git (`.gitignore` refuses `.p8` files), a message or a picture |
| Build numbers | Expo's, one higher each build (`eas.json`, `appVersionSource: remote`) |
| The tool | Expo's `eas-cli`, pinned in `apps/mobile/tools/eas` (outside the workspace, so no check installs it): `corepack pnpm --filter mobile eas-setup` once per folder |
| Testers | TestFlight group "Friends" (41k-iv, 2026-12-27): one public link, at most 100; it opens once Apple has reviewed the test. The test's words and the review's details are Kd's to write (`rulings/2026-12-27-41k-iv.md`) |

Kd's Expo account holds KWAZO's signing, so it keeps two-step sign-in on (expo.dev → **Account settings** → **Security**).

## The key (made once, 2026-12-10)

App Store Connect → **Users and Access** → **Integrations** → **App Store Connect API** → **Team Keys** (the first time,
**Request Access**, approved at once) → **Generate API Key**: name `Expo KWAZO`, access **Admin** → **Download** (Apple
gives the file once). The file goes into `~/.kwazo`, never opened. **If it is ever seen outside the laptop:** the same
page → **Revoke**, make a new one the same way, and write its Key ID and file name into `app-store-connect.json`.
Why a key and not Kd's Apple password: `rulings/2026-12-10-41i.md`.

## The first time (Kd, in his own PowerShell window, a few minutes and Expo's wait)

Expo makes the certificate and the profile only after a person says yes; a terminal's tools cannot answer it.

1. Start → type **PowerShell** → Enter. Then: `cd D:\Projects\ai-home-gym` and `corepack pnpm --filter mobile iphone-version`.
2. Expo's questions: "Generate a new Apple Distribution Certificate?" → **Y**. "Generate a new Apple Provisioning Profile?"
   → **Y**. Anything about push notifications or a push key → **N** (notifications are 41j's). A question not on this
   list: copy its words to the terminal and wait.
3. "Waiting for build to complete": the window may be left open or closed; the build goes on in Expo's cloud and the
   terminal follows it (`eas build:list`). Expo's free plan queues it behind paid builds.
4. KWAZO's page in App Store Connect, which Apple's key cannot make: **Apps** → **+** → **New App** → iOS, name **KWAZO**,
   primary language English (U.S.), bundle ID `com.kwazo.app` (the build registered it), SKU `kwazo`, full access. If
   Apple says the name is taken, stop and tell the terminal: the name is Kd's choice.
5. The terminal writes that app's Apple ID (App Information → **Apple ID**, a number, not a secret) into `eas.json`
   (`submit.store.ios.ascAppId`), so every send asks nothing.

## Sending an update (the terminal, once the first time is done)

1. `corepack pnpm --filter mobile iphone-version` from a clean commit, asking nothing now: Expo builds it (one of 15 iPhone builds a month on
   the free plan), the laptop downloads it to `apps/mobile/store-builds/iphone-<build>/` and checks it
   (`scripts/iphoneStoreCheck.mjs`). The check stops a build with the wrong id or version, encryption unanswered, plain
   http allowed, a sentence before a permission that is not KWAZO's own (`IPHONE_ASKS`), a folder's copy's server or
   links, no code of its own inside, or signing that is not the App Store's.
2. `corepack pnpm --filter mobile iphone-version --send`: the newest checked build goes to Apple. Apple checks it by itself,
   with no person, and emails Kd when it is ready in TestFlight, or what it refused.

Verify: App Store Connect → **Apps** → **KWAZO** → **TestFlight** lists the build as ready (not "Invalid Binary").
Apple's email after an upload lists warnings too ("Although delivery was successful"): each is read, and one with a
date (ITMS-90725, the Xcode version from April 2027) is handled before that date.

## When the app changes, what changes with it

| The app gains… | Change too |
|---|---|
| a permission | its sentence in `IPHONE_ASKS` (`app.config.ts`), handed to its package's plugin; the check refuses any other |
| a kind of data, an outside company, a longer keep | the privacy policy (`packages/shared/src/legal.ts`) and Apple's privacy answers (41m) |
| a right switched on for `com.kwazo.app` at Apple (Sign in with Apple since 41k-i, notifications, purchases) | Apple marks the App Store profile invalid: delete it before the next build (App Store Connect API `DELETE /v1/profiles/<id>`), and Expo's unattended build makes a new one with the right |
| a new version for the stores | `STORE.version` in `app.config.ts`, which Android's store app shares |

## Sign in with Apple and with Google on iPhone (41k-i, set up 2026-12-16)

| What | Where |
|---|---|
| Sign in with Apple, switched on for `com.kwazo.app` | the team key, by the App Store Connect API (`APPLE_ID_AUTH`, the App ID primary); its App Store profile must be made again before the next build (above) |
| Sign in with Apple's key | Kd's, Keys → "KWAZO Sign in with Apple" (primary App ID `com.kwazo.app`): `~/.kwazo/signin-<Key ID>.p8` and his Google Drive; the server's copy and its four settings are in `RUNBOOK/test-server.md` |
| Emails to a hidden Apple address | Certificates, Identifiers & Profiles → Services → Sign in with Apple for Email Communication: `getkwazo.com`, `send.getkwazo.com` (Resend's sending address), the `hello@` and `invites@` addresses on getkwazo.com, each with Apple's SPF tick. A new sending address is added there first, or Apple's relay refuses it |
| Google's iPhone sign-in | Google Cloud, project "AI Home Gym" → Google Auth Platform → Clients → "KWAZO iPhone" (iOS, `com.kwazo.app`): its id is `apps/mobile/googleIphone.json`, not a secret. Google Auth Platform → Audience: In production since 2026-12-16 (it was Testing, with no test users, so Google refused everybody else), branding "KWAZO" with getkwazo.com and its Privacy Policy and Terms, no logo (a logo brings Google's review) |


## Paying through the App Store (41l; set up 2026-12-31)

**Every step below was done with Kd on 2026-12-31, but the reviewer's picture on each of the three products** (steps 3 and 4);
what is left is in `handoff/2026-12-31-app-store-selling.md`. The table stays as the record of what is set and where. Apple sells
nothing, not even to its sandbox testers, unless the agreement in step 1 is active.

| # | Where | What |
|---|---|---|
| 1 | App Store Connect → Business | Kd's **Paid Apps agreement**: his bank account and tax forms. Kd's own, never a terminal's |
| 2 | Apple Developer → App Store Small Business Program → Enroll | Apple: *"a reduced commission rate of 15% on paid apps and Apple In-App Purchases"*; it needs step 1 first (Apple: *"Review and accept the latest Paid Apps agreement"*). Without it Apple's standard rate applies |
| 3 | App Store Connect → KWAZO → Subscriptions | One subscription group, **KWAZO Pro**, with two auto-renewable subscriptions: product id `kwazo_pro_monthly`, 1 month, $7.99, and `kwazo_pro_yearly`, 1 year, $69.99 (Kd, 2026-12-05; Apple sets the other countries' prices from the US one). India's own typed by hand for the **India** storefront, ₹199 and ₹1,499 (Kd, 2026-12-25), since Apple otherwise sets it from the US price; if Apple has no such price, stop and ask Kd. 17 more countries have their own (Kd, 2026-12-31, `LOCAL_PRO_PRICES`). Every price is read back against `packages/shared/src/storePrices.ts`. Sold in 161 of 175 countries, the 14 left out in `rulings/2026-12-31-app-store-selling.md`; both plans on level 1; Purchase Options without multiseat purchases, the App Store alone; the yearly's **1 Year Upfront** alone. Each with its English name and description, the KWAZO Pro page's picture for Apple's reviewer. **Billing Grace Period on**, 16 days, paid-to-paid renewals, Production and Sandbox, so a failed renewal keeps KWAZO Pro while Apple retries, as Google's grace does (the server reads it as `past_due`). **Family Sharing never switched on**. The ids are the server's (`packages/shared/src/storePlans.ts`): any other id gives nothing |
| 4 | App Store Connect → KWAZO → In-App Purchases | A **Consumable**, product id `kwazo_scans_150`, $1.99, sold in every country, each country's price Apple's own from the US one but India's, typed by hand, ₹99 (Kd, 2026-12-25, `rulings/2026-12-25-21l.md`); if Apple has no such price, stop and ask Kd. Same id as Google Play's |
| 5 | App Store Connect → Users and Access → Integrations → In-App Purchase | A key for RevenueCat (its `.p8`, key id, issuer id) into `~/.kwazo` and RevenueCat (step 6), never into git |
| 6 | RevenueCat → KWAZO → Apps → New → App Store | Bundle id `com.kwazo.app`, the In-App Purchase key of step 5 with its Key ID and the Issuer ID; no App Store Connect key, so RevenueCat says 'Could not check' beside each product. RevenueCat then shows its **App Store Server Notifications** address: App Store Connect → KWAZO → App Information → App Store Server Notifications, Version 2, the same address for Production and Sandbox |
| 7 | RevenueCat → KWAZO → Products, Entitlements, Offerings | `kwazo_pro_monthly` and `kwazo_pro_yearly` attached to the entitlement `pro`; the default offering's **Monthly** package gets `kwazo_pro_monthly` and **Annual** gets `kwazo_pro_yearly`, beside Google's in the same packages. `kwazo_scans_150` (App Store) as **Consumable**, attached to no entitlement |
| 7b | RevenueCat → KWAZO → Integrations → Webhooks | The one KWAZO webhook covers the App Store app too, in both environments (`RUNBOOK/test-server.md`, "Paying in the app: RevenueCat"). Without it Apple's cancellations, failed payments and refunds never reach the server |
| 8 | RevenueCat → KWAZO → API keys | The App Store app's public key, `appl_…`, into `IPHONE_PURCHASES_KEY` in `apps/mobile/app.config.ts` (made to be inside the app, like Google's `goog_` key; the test refuses any other shape), committed with the release |
| 9 | Certificates, Identifiers & Profiles → Identifiers → `com.kwazo.app` | In-App Purchase is ticked. If anything there changes, the App Store profile is made again (the table above) |

**Before anybody pays, on the TestFlight build that carries the key** (Apple's sandbox takes no money; TestFlight's
purchases are sandbox too, and the server gives KWAZO Pro for them, as for Google's test cards): a Sandbox Apple Account
(App Store Connect → Users and Access → Sandbox) buys Monthly; RevenueCat's record of the person (`GET
https://api.revenuecat.com/v1/subscribers/<store id>`, their `store_id` in the live database's `store_people`, the secret key
in `~/.kwazo/revenuecat-secret.txt`, never printed)
shows `store` `app_store` and `is_sandbox` true, and `GET /v1/subscription` says `from` `app_store`; Settings says "Manage in
the App Store"; Restore purchases on the same phone brings it back after a reinstall. Then auto-renew turned off in the
sandbox account's subscriptions reaches the server by itself, within a minute and with nobody pressing Check again: the
worker's log says `store_plan.cancel_scheduled` and Settings says "Ends on …" (RevenueCat's webhook, step 7b). A member of a paying business, in any country,
with today's scans used buys one pack: `GET /v1/nutrition/scan-packs` says 150 more. This is also on the borrowed
iPhone's list ("a test purchase and Restore", `handoff/2026-12-05-iphone-plan.md`).

**For 41m, the App Store page and Apple's review:**

- Apple, on subscriptions (developer.apple.com/app-store/subscriptions, read 2026-12-16): *"your app and App Store metadata
  must include links to your Terms of Use and Privacy Policy."* The KWAZO Pro page has both; the listing gets the Privacy
  Policy address in its own field and the Terms of Use address (`https://getkwazo.com/terms`) in the description or the
  EULA field.
- **The notes give each part a reviewer could refuse with Apple's rule beside it, in Apple's words** (Kd, 2026-12-30,
  `rulings/2026-12-30-41n.md`). Read again on the day; as read on 2026-12-30 (the guidelines of 16 October 2026):

  | Part | Rule |
  |---|---|
  | KWAZO Pro and extra scans are sold to a person only through Apple (Settings → Subscription → See KWAZO Pro) | 3.1.1 |
  | A business buys its plan on the website and its members use what it bought; a member is never asked to pay for that plan and is sent nowhere to (a member's own extra scans are bought through Apple, the row above) | 3.1.3(b). 3.1.3(c) is out since 2027-01-01 (a business's members are neither employees nor students), kept for a reply to Apple |
  | Members pay their business by card, for what is used there; the test card's number is given | 3.1.3(e) |
  | What books a live online class is not sold in the iPhone app, in any country | 3.1.3(d) |
  | A photo goes to OpenAI only after Agree, under the photo (41n) | 5.1.2(i) |
  | Sign in with Apple; Delete account; Report, Block, the words filter and the photo check | 4.8; 5.1.1(v); 1.2 |
  | Apple Health is read only, never for advertising; the locked screen is for a run alone | 5.1.3; 2.5.4 |

- **Three sign-ins, each with its code in the notes** (Apple: *"include it in the Notes field in advance"*): a person whose
  KWAZO Pro has ended, who can buy and restore (Apple: *"a demo account with an expired subscription"*); a member of the Demo Gym with everything filled; a former member, whose
  access has ended. They are `APPLE_REVIEW_SIGN_INS` on the server, and how one a reviewer deleted is put back is in `RUNBOOK/test-server.md`,
  "Apple's reviewers' sign-ins". The Demo Gym's free trial ends 28 February 2027 and must outlast the review; its card payments are in Square's test mode.
- Apple asks for no video up front (only *"apps with required hardware must provide a video"*, and the heart rate strap is
  optional), and one is sent all the same (Kd, 2026-12-31): the whole workflow, the website and the iPhone app, nothing of
  Android in it. Made 2026-12-31 (41p) with three people, the same three as the sign-ins: Alex buys KWAZO Pro, Sam is a member, Jordan's
  membership has ended. Video, PDF and the three products' pictures are on Kd's laptop in `D:\KWAZO video\For Apple`; the store's nine
  pictures, 1290 by 2796, Kd's own design since 2027-01-01, are in `apps/mobile/store/iphone/`. Google's has the website and the Android app. The Notes field holds 4,000 bytes: the sign-ins, the business
  model and the main rules go there, everything else in an attached PDF. They also list the outside services by name, OpenAI among them, and the iPhones tested.
- The page names no other company and no price in its name, subtitle or pictures (2.3.7, 2.3.10). One look on an iPad first
  (2.4.1): the iPhone walk has none.
- Online classes (41l's round one, H1): a business's live online class is joined from the app with a pack or membership
  the member buys in the app through Square; Apple, 3.1.3(d): *"One-to-few and one-to-many real-time services must use
  in-app purchase."* Kd's option 1 (`rulings/2026-12-16-41l.md`, narrowed in `rulings/2026-12-16-41l-ii.md`), built by
  41l-ii, in every country since 41n: on an iPhone, a membership or pack that can book an online class on the timetable
  says "Not available for purchase in the app." where Buy was, and its bills "Payment is not available in the app." where
  Pay now was; the review notes can say so. The server with 41l-ii goes on the online server before an iPhone build that
  carries it (41k-iv's update does): an older server refuses the iPhone's `iphone=true` on the price list.

## Sending a version to Apple's review (41m; first done 2027-01-01)

The team key (`reviews/app-store-read/asc.mjs`, kept out of git) fills most of the page; a few parts are the browser's alone.

| Part | How |
|---|---|
| Words, pictures, build, category, price, countries, copyright | the key |
| Age rating | the key: `ageRatingDeclarations`. Users' content, social media, messaging, health or wellness topics: yes; contests: frequent; the rest none; override 16+ |
| The reviewer's Notes, sign-in, contact and attachment | the key: `appStoreReviewDetails`, `appStoreReviewAttachments`. Once made, every change must carry the four contact fields |
| App Privacy | the browser only: 15 kinds of data, each "App Functionality", linked to the user, not used to track; Fitness and Other Data also "Product Personalization", Product Interaction also "Analytics"; then **Publish** |
| Content rights | App Information: yes, with the rights (food data, the map) |
| Regulated medical device | App Compliance: No |
| The draft and **Submit for Review** | the browser, Kd's press |

- **Notes:** 4,000 bytes at most; the text is `apps/mobile/store/iphone/review-notes.txt`, its three sign-ins filled in from `~/.kwazo/apple-review.txt` on Apple's page alone.
- **One attachment only.** The PDF and the film go as one ZIP, with no folder and no password.
- **China mainland** is off: with it on, Apple asks for a security assessment and a filing about AI. Its two rows on App Compliance stay "Missing Info" and stop nothing.
- **The first products go in the same draft as the version.** The version page has no list of them: press **Add for Review** on the version (this only makes the draft), then
  on the subscription group's page, then **Edit** beside its subscriptions, tick them, **Add for Review**, then on the in-app purchase's page, each time choosing the draft
  already there. **Submit for Review** turns blue when nothing is missing.
- **While Apple reviews:** the put-back command once a day (`RUNBOOK/test-server.md`), fresh check-ins at KWAZO Demo Gym each week, and nobody signs in as the three reviewers.

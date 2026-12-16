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
| Testers | None yet: friends with iPhones are asked in at 41k-ii, after the full walk on all four iPhones, when Apple reviews the test once |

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


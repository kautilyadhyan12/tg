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
| Testers | None yet: friends with iPhones are asked in at the end of 41k (Sign in with Apple and Google), when Apple reviews the test once |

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
| Sign in with Apple, notifications, purchases | 41k, 41j, 41l: Expo adds the right to the App Store profile at the next build |
| a new version for the stores | `STORE.version` in `app.config.ts`, which Android's store app shares |

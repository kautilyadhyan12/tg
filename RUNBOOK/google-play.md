# Google Play: KWAZO (`com.kwazo.app`)

ROADMAP Stage 5 21c-ii. How the app reaches Google Play, what each of Google's forms holds, and what must change with the app.
The answers as first typed in, and why: `rulings/2026-11-15-21c-ii.md`, `handoff/2026-11-15-21c-ii.md`. Secrets are named by
where they live, never by value: the reviewers' pair is `~/.kwazo/review.txt` on Kd's laptop, the upload key
`~/.kwazo/kwazo-upload.jks` with `upload.properties` (a copy in Kd's Google Drive).

| What | Value |
|---|---|
| Account | Kd's personal Play Console account, developer name **KWAZO**, declared a **trader** |
| App | KWAZO · `com.kwazo.app` (can never change) · free · English (United States) |
| Test track | Closed testing, **Alpha**: all 178 countries; testers = the Google Group `kwazo-testers@googlegroups.com` (anyone joins; members seen by managers only); feedback `support@getkwazo.com` |
| Signing | Play App Signing: Google signs what people install; we sign each upload with the upload key |
| Store files | `apps/mobile/store/`: `listing.md` (the words), `play-icon-512.png`, `play-feature-1024x500.png`, `screenshots/` |
| Data safety | `apps/mobile/scripts/playDataSafety.mjs`, exactly what Play Console holds |

## Sending an update

1. Build it on the laptop, in a folder whose `apps/mobile/google-services.json` names `com.kwazo.app` (git ignores the file: feature folder 1 has it, 41k-iv copied it to feature folder 2), with no other folder testing or building (its bundler and Gradle each took up to 2.2 GB on 2026-12-05, and another folder's tests took free memory under 1 GB): `corepack pnpm --filter mobile store-version` (about 40 minutes; refuses uncommitted changes; the
   files land in `apps/mobile/store-builds/<build number>/`). Its check (`scripts/storeCheck.mjs`) stops a build with the wrong
   id, below Android 16, built-in settings other than the online server, plain http, debugging, another key, a library not on
   16 KB pages, **a permission the Data safety answers do not cover**, or (21h-i) code shrunk with a class a native library or
   the manifest names, or anything on the check's own list, renamed or removed, no deobfuscation file inside, or a picture,
   font or sound the screens use missing or emptied (`scripts/shrinkCheck.mjs`: it names the class; keep it in
   `apps/mobile/keep-rules.pro`, with its reason). It does not check a method a native library looks up by name inside a
   class it keeps: the walk below does. Since 21h-i Gradle takes up to 3 GB for the
   shrinking: start it as a program of its own (PowerShell `Start-Process`), or a low-memory moment can close the window and
   cancel the build. The deobfuscation file of each version is also kept in `~/.kwazo/mappings/<build number>/`, never in git.
2. Play Console → **Test and release** → **Testing** → **Closed testing** → **Alpha** → **Create new release** → upload the
   `.aab` → release notes `<en-US>` … `</en-US>` → **Next** → **Save**. Google Play reads the deobfuscation file from inside the
   `.aab` since 21h-i, so its old "no deobfuscation file" warning should not show; if it does, upload
   `~/.kwazo/mappings/<build number>/mapping.txt` on the version's **App bundle explorer** → **Downloads** page.
   Before step 2, walk the store file itself on a phone (21h-i): a version shrunk differs from every folder's copy. Every
   screen that reaches the phone's own parts: sign-in (code and Google), the camera and Follow along, an outdoor run with the
   screen locked a few minutes and its route on the map, an indoor run, the strap search, Health Connect, a notification with
   the app closed, the meal photo and the barcode, the pass, Add card, a share card to Photos and Instagram, the plans page's
   prices, a link that opens the app; the phone's log read throughout (`adb logcat`, no ClassNotFound, NoSuchMethod, crash).
3. **Publishing overview** → **Submit N changes for review**. Managed publishing is off: an approved change reaches testers by
   itself. Google: *"Review usually takes seven days or less"*.

Verify: the release reads "Available to testers" on the Alpha track, and a tester's Play Store offers the new version.

### The first version that sells KWAZO Pro and extra photo scans (ROADMAP 21i-iii; Kd, 2026-12-16 and 2026-12-25)

What each thing costs is `packages/shared/src/storePrices.ts` (`rulings/2026-12-25-india-pro-price-plan.md`,
`rulings/2026-12-25-21l.md`, `rulings/2026-12-31-app-store-selling.md`): KWAZO Pro $7.99 a month and $69.99 a year, in India ₹199 and
₹1,499, and in 17 more countries its own (`LOCAL_PRO_PRICES`); 150 extra photo scans $1.99, in India ₹99.

Before step 2 sends it to testers, and with the live server on the same commit (the server first: it is what tells the phone
which product to sell). Once a pack of 150 is sold, the live server is never put back to a commit from before 21l (pull request
906): the older rule would take the 150 back as refunded.

0. **Google's 15 % fee.** On KWAZO Pro Google takes 15 % by itself; on a one-time product only from a developer enrolled in its
   15 % service fee tier, otherwise 30 % (Google, "Service fees" and "Enroll in the 15% service fee tier", read 2026-12-25; at
   30 % the ₹99 still leaves ₹38 in the worst case). Play Console → the **Associated developer accounts** page → create an
   **Account Group**, say whether Kd has other developer accounts, accept the tier's terms. It needs his payments profile. Kd's own.

1. **Test and release** → **Testing** → **Internal testing** → **Create new release** → upload the `.aab` → **Save** and roll
   it out to internal testing alone. Google lets products be made only once a file that takes payments is uploaded.
2. **Monetize with Play** → **Products** → **One-time products** → **Create**: product id `kwazo_scans_150`, price $1.99, every
   other country converted from it by Google, then India's own typed by hand, ₹99; sold in every country; **Activate**. Its
   buy option must read **Backwards compatible** (Google marks the first one made so by itself; RevenueCat's staff say its package
   shows no other). **Settings** → **License testing**: the phone's Google account.
   **Monetize with Play** → **Products** → **Subscriptions** → `kwazo_pro`: base plan `monthly` at $7.99 and `yearly` at $69.99,
   every other country converted by Google; then India's own typed by hand, ₹199 and ₹1,499, and the 17 countries' of
   `LOCAL_PRO_PRICES`, the same as at the App Store; **Activate** each base plan.
3. RevenueCat → KWAZO (Play Store) → the product `kwazo_scans_150`, type **Consumable**, attached to no entitlement; and
   `kwazo_pro`'s two base plans, `monthly` and `yearly`, each attached to the entitlement `pro` and put in the default offering, in
   its **Monthly** and **Annual** packages. The KWAZO Pro page reads its two prices from that offering: without it, no price shows.
   Read the prices back by eye with Kd, before anybody buys, and write down what each says: Play Console's price table for the
   three prices in **India** and the **United States** against `storePrices.ts`; whether they hold tax inside. The camera's box
   on Kd's phone (step 4) must say ₹99, and KWAZO Pro's page on Kd's phone (an Indian Google account) must say ₹199 and ₹1,499: if it says any
   other, stop. Read Google's own page that day on subscriptions in India (a limit on their price, none on ours is known).
4. On the phone, the internal test's version, signed in as a member of a paying business, in any country, with today's scans
   used: buy one pack (a licence tester pays nothing), scan once, then refund it (RevenueCat → the customer → the purchase →
   **Refund**). Read the person's record after each step (`GET https://api.revenuecat.com/v1/subscribers/<store id>`, its
   `non_subscriptions`, with the secret key in `~/.kwazo/revenuecat-secret.txt`, never printed; the store id is the person's
   `store_id` in the live database's `store_people`, never their KWAZO id) and
   `GET /v1/nutrition/scan-packs`: 150 after the purchase, 149 after the scan, 0 after the refund. If RevenueCat keeps the
   refunded purchase in `non_subscriptions`, stop: the server must read refunds another way before any tester gets Buy.
5. KWAZO Pro on the same phone, signed in as somebody in no business: buy **Monthly** as the licence tester; RevenueCat's
   record must hold `kwazo_pro` with `product_plan_identifier` `monthly`, and Settings must say KWAZO Pro. Cancel it, let it
   end (a tester's month is minutes), then the same with **Yearly**. If Settings stays on the free plan, stop: the server read
   Google's plan by the wrong name once already (21e-v), and nobody may pay before it reads it right.
6. The pack on a second account: buy a pack, sign in to another KWAZO account on the same phone, open KWAZO Pro and press
   Restore purchases, then read both people's records. Whether RevenueCat moves a pack is not in its documents; if it does,
   the scans not yet used must be on the second account alone (`GET /v1/nutrition/scan-packs` as each).
7. Only then step 2: the closed test.

## When the app changes, what changes with it

| The app gains… | Change too, in the same pull request or the same day |
|---|---|
| a permission | `storeCheck` stops the build: answer it in `playDataSafety.mjs` (its test says what is missing), then Play Console → **App content** → **Data safety** to match |
| a kind of data, an outside company, a longer keep | the privacy policy (`packages/shared/src/legal.ts`, CLAUDE.md §4), `playDataSafety.mjs`, then Data safety in Play Console |
| a Health Connect permission | `storeCheck` and `playDataSafety.mjs` as for any permission; then the release page's **Go to declaration** → **Health apps** → **Health data permissions**: a description of its use, as the privacy policy's 3.12 says; then **Save** the release again, or it is not in Publishing overview |
| a new foreground service type | **App content** → **Foreground service permissions**: the task and a video of the steps (the map and any personal notification blurred) |
| workouts, the camera's form check, any feature named nowhere yet | `listing.md` and new pictures; Play Console's store listing; real screens are not AI-labelled, AI-made art is |
| purchases through Google Play (21e) | the content rating's "purchase digital goods" answer becomes Yes; Data safety's Purchase history stays |
| a new Google signing key (Play Console → **App integrity** → **Play app signing** → **Copy all certificate fingerprints**) | an Android OAuth client for each new SHA-1 in Google Cloud, project "AI Home Gym" → Credentials, package `com.kwazo.app`; without it, Continue with Google fails on the copy from Google Play |

## Google's reviewers

- Play Console → **App content** → **Sign in details** → "Demo account": the pair from `~/.kwazo/review.txt` (Kd types it; it is
  never in git, a message or a picture) and one line saying it signs in by a code that never changes and is a member of
  **KWAZO Demo Gym**. "Full access" is ticked only while that is true. Google's own test devices are NOT allowed to use it: their
  robots on many phones would sign the human reviewer out (one phone at a time per account).
- **KWAZO Demo Gym** (the live console, owner Kd): Austin, US, Morning Yoga Mon/Wed/Fri 07:00, member "Alex Demo" = the
  reviewers' address. A business's members get its features only while it is on a plan: its free trial ends 2026-11-26, so it
  needs a plan before any later review.
- Never sign in as the reviewers' account on your own phone while a review is on; sign out of it after any use.
- If the pair is ever seen outside the laptop file, make a new one (`test-server.md`, "Google's reviewers' sign-in"), change
  the server's settings and Sign in details together.

## Testers and production access

- After approval, send testers two links: the group (https://groups.google.com/g/kwazo-testers, press **Join group**) and the
  test's **Join on the web** link (Alpha → **Testers**). They become testers, then install from Google Play.
- Google: *"a minimum of 12 testers who have been opted in continuously for at least 14 days"*; no country rule. Production
  access is applied for the day after the 14 days, with at least 12 still in (aim for 15 to 20).
- A copy built on the laptop has another signature: uninstall it before installing from Google Play.

## Before the public launch

- A business address in Kd's Google payments profile: for a trader on a personal account Google writes *"your address will also
  be publicly displayed"*, to users everywhere from 2027-03-01.
- Data safety's "delete some data without deleting the account" is answered No until `/delete-account` has a section with the
  steps (the web folder's); then Yes, with its link.
- **Production** countries chosen there (the closed test's countries do not carry over).

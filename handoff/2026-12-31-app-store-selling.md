# Handoff · 2026-12-31 · Selling through the App Store, set up (feature folder 2, branch `app-store-selling`)

Why: steps 3 to 9 of "Paying through the App Store" (`RUNBOOK/app-store.md`) end in the key inside the iPhone app, so they come before the final build.

1. **Set up with Kd, screen by screen, each part read back from Apple by its API:** the group KWAZO Pro with `kwazo_pro_monthly` and
   `kwazo_pro_yearly`, the pack `kwazo_scans_150`, their words, prices, countries, level and grace; In-App Purchase was already on for `com.kwazo.app`.
2. **RevenueCat:** the app KWAZO (App Store) with "Valid credentials"; Apple's notifications to it, Version 2, Production and Sandbox; the three products,
   the two plans on `pro` and in the default offering; the webhook "KWAZO server", which had never been made: every app, both environments, signing on.
3. **The 17 countries' prices** (`rulings/2026-12-31-app-store-selling.md`) were typed in through Apple's API on Kd's yes: 34 prices changed, and all 175 countries of
   both plans compared with a copy from before: nothing else had.
4. **In this pull request:** `IPHONE_PURCHASES_KEY`; `LOCAL_PRO_PRICES` (`storePrices.ts`), held to the worst case in `priceList.unit.test.ts`; the runbooks and the spec.
5. **Secrets, in `~/.kwazo`:** the In-App Purchase key (`SubscriptionKey_<Key ID>.p8`) and `revenuecat-webhook-secret.txt`.
6. **Open, at the release:** the webhook's secret and RevenueCat's secret key into the online server's `api.env` (`RUNBOOK/test-server.md`), then RevenueCat's
   "Send test event". Until then the webhook reaches a server that refuses it.
7. **Open, before Apple's review:** the reviewer's picture on each of the three products (the KWAZO Pro page and the scans' box on an iPhone), without which Apple says
   "Missing Metadata"; the 14 countries left out of the whole app too (Pricing and Availability).
8. **Open, later:** RevenueCat's "Apple Small Business Program" date, once Apple's email says Kd is in; Google Play's three products and its same prices, not made there yet.
9. **Next:** the release: the online server, Android and the iPhone's final build on one day, then the friend's sandbox purchase and Restore (`handoff/2026-12-31-app-store-first.md`).

**2026-12-31 · Merged as PR #963** (Kd: *"merge when green"*). No review round: the code that sells was reviewed in 41l and 21e-v, and this adds its public key and a written
price list that charges nobody; the friend's sandbox purchase at the release is its proof.

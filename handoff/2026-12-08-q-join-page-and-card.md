# 2026-12-08 · Stage 2 item 29 (the web folder): a page people join from, and its card, the plan (branch `q-join-page-and-card-plan`)

- **Why:** Kd's idea of a printable card with a QR that opens a page where people read about a business and join it.
- **What this job is:** records only, no code. Spec Part 3 §16.11, ROADMAP item 29 (Q1 to Q8) and M11 under item 27 (bank transfer switched off, Kd's ruling) and an After launch line (automatic monthly payment from a bank account),
  `rulings/2026-12-08-q-join-page-and-card.md`.
- **Read while planning, so the next terminal need not:** the page exists (`apps/web/src/pages/GymPublicPage.jsx`,
  `apps/api/src/modules/orgs/gymPage/routes.ts`, table `gym_pages`), with no memberships, no logo and one look ·
  `gyms.slug` is set once and nothing changes it · `gyms.logo_key` exists and nothing writes it · membership kinds are
  recurring, one_time, pack and trial, with `sold_in_app` · a lead's sources are walk_in, website, social, friend, other ·
  the web has `jsqr`, the phone has `qrcode-generator` 2.0.4 · the website is drawn in the browser and served by Caddy
  (`infra/Caddyfile`), which already treats `/gyms/{slug}?embed=1` apart · the payment page is `createPaymentLink` in
  `apps/api/src/modules/orgs/payments/square.ts`, with Apple Pay and Google Pay on.
- **Square's documentation, read 2026-12-08** (`developer.squareup.com/docs/checkout-api/optional-checkout-configurations.md`
  and `docs/payments-api/take-payments/cash-app-payments.md`): a payment link can take a bank transfer, on by default for a
  business that may; Cash App payments are "supported only in the United States", and "You cannot store a buyer's Cash App
  account on file".
- **Not confirmed:** that a bank transfer really shows on our payment pages (M11 tries it first) · whether Square's page takes
  Interac e-Transfer in Canada (not looked up) · that Mindbody, Glofox or PushPress let a business choose pay online or at
  the desk for each membership (said from general knowledge, not read).
- **Open for the jobs' own plans:** Q1, the age the app is for (16 and over, 18 in India: `rulings/2026-12-05-14e-plan.md`), and the privacy policy's words ·
  Q4, Kd's yes to `qrcode-generator` on the web, and the website's final address · Q6, agreed with the folder that releases
  the server · Q7, whether one tick sells a membership both in the app and on the page.
- **Next in this folder** (Kd, 2026-12-08: item 29 first): Q1, in a fresh terminal, by `build the next thing`; the order is in ROADMAP Stage 2's header and `FOLDER.md`. Item 28 after it.
- **Also read for Kd on 2026-12-08:** PayPal cannot be taken through Square (its payment page's list is Apple Pay, Google
  Pay, Cash App Pay, Afterpay and bank transfer; "PayPal" is nowhere in Square's API definition); he did not ask for it to be
  planned. How people pay: the United States, credit cards 35 %, debit 30 %, cash 14 % (the Federal Reserve's diary, 2024);
  Canada, credit 33 %, debit 30 %, automatic bank payments 14 %, cash 11 %, online transfer 7 % (Payments Canada, 2024).
- **Merged** 2026-12-08, PR #770.

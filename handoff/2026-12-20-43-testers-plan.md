# Handoff · 2026-12-20 · 43, what the first testers said: the plan (feature folder 2; a planning terminal; branch `43-testers-plan`)

Kd's decisions and the terminal's own: `rulings/2026-12-20-43-testers-plan.md`. No code, no test, no package, no money.

- **Why:** Kd brought his testers' complaints (the Dashboard's picture, "Hours Trained", a long setup with boxes to tick,
  "biriyani" finding nothing, the Places page, the email in the greeting). Planned on Fable 5.2; every job is built on Opus.
- **Done:** four drawings Kd said yes to, in feature folder 2's `reviews/2026-12-20-testers-drawing/` (not in git):
  `1-dashboard.png`, `2-setup.png`, `3-places.png`, `4-gym-inside.png`, made by `board.html`, `places.html`, `inside.html`
  (open the HTML for exact sizes and colours). His 15 new pictures are in its `new/`, full size: the builder cuts and shrinks
  them to small webp files. ROADMAP item 43 in six jobs (43a to 43f).
- **Read on the phone that day** (Feature 2 on Kd's moto g35, 1080 × 2400, no setting changed; pictures in
  `reviews/setup-look-2026-12-20/`): the Dashboard's picture is drawn at 55% of the screen's height; a free account's four
  boxes read "last 7 days" over "Total Sessions" and "Hours Trained"; a new account lands on the Dashboard greeted by the
  front of its email (`displayNameFromEmail`), and About you's name box holds the same; setup is six bars, two ticks and a
  page of its own for "You're all set"; six of the Gym tab's pages are a small title and loose text.
- **Read in the code and the database that day:** the 7-day read the Dashboard already makes holds each day's sessions,
  time and calories, so 43a needs no new route. In `aihg_b`'s 13,225 foods "biryani" matched 3 and "biriyani" 0 (the search
  is whole words, `to_tsquery`); on the phone "biriyani" found four packaged products and no cooked dish; 24 of 42 Indian
  food words matched nothing (daal, khichdi, rajma, chole, pulao, raita, lassi, kheer, tikka, korma, dahi, aloo among them).
  Push-ups, plank, where you train, equipment and every "Also work on" goal but Build muscle change nothing yet: item 36.
- **For 43a's builder:** the picture is `new/dash-b.png` (3:2, figures in the middle, cream to the sides), whole; Kd was
  told the sides stay cream. The greeting shows no name while the name is still the front of the email.
- **For 43b's builder:** three kept agreements exist today (`sign_up`, `health_step`, `plan_screen`, `packages/shared/src/
  health.ts`) and Finish waits for the last two; the plan says how one agreement at the start is kept for a new account and
  what an account that already agreed sees, and changes `legal.ts` in the same pull request. Before you start stays first.
  You're all set's figure follows the gender. About you scrolls under its picture; Continue stays at the foot. Not checked:
  whether a press on Start Training can also tick a goal as setup opens (seen once in a walk, not seen the second time).
- **For 43e and 43f:** eight of his pictures are the boxes' (`new/inbox.png` … `new/membership.png`); Leaderboard and
  Challenges already have a picture top. The walk's member is `kd.41lii@example.com` in `aihg_b` (Asana Studio Austin and
  London, both empty); Buy and Waiver did not show for that member and were not pictured.
- **The briefs (2026-12-21):** feature folder 2's `reviews/43-briefs/`, not in git: `RULES.md` (how every job of item 43 is
  built on Opus high: what is read, no exploring, the drawing as the contract, the named tests only, one push) and one brief
  for each job with what the person sees, the files, the design and the tests. A job reads `RULES.md` and its own brief.
  43b is one terminal (the one agreement, then the four screens); the server asks for neither later tick at Finish
  (searched `apps/api/src` on 2026-12-21), so 43b is Ordinary. 43f is two terminals: one draws, one builds all six pages.
- **Open:** nothing is built. Kd has not named the order.
- **Next here:** 43a to 43f in the order Kd gives; 41k-ii, 21e-v and 41m as before.

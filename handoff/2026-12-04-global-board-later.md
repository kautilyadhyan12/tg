# 2026-12-04 · 38a, the global board waits for users (feature folder 2; branch `global-board-later`)

- **Why:** Kd moved Stage 5 item 38 (the global board, its rank, Follow and a stranger's profile) to after launch, kept
  and not shown (`rulings/2026-12-04-global-board-later.md`). **Screen job** (no review), Opus 5.5 xhigh, Kd's "go".
  Worst thing: hiding a gym member's own rank with the Coming soon; that test was written first.
- **Built:** `WORLDWIDE_SHOWN = false` in `apps/mobile/src/screens/achievements/achievementsRules.ts`. The Leaderboard tab
  (`BoardTab.tsx`) hides "Worldwide · Coming soon"; a failed read of the person's gyms says "The leaderboard couldn’t
  load." with Try again. The Dashboard shows no Your Rank box, and Achievements no Leaderboard tab (`tabsShown`, Kd at
  the click-through), for somebody with no gym. Nothing deleted: true brings them back.
- **Verified:** mobile tsc and eslint (remembering), and jest on `leaderboard`, `achievements`, `dashboard` and `app`
  tests: 90 of 90; each new no-gym test was red on the code before it. Walked on Kd's phone (Feature 2): a member
  (Zed) keeps Your Rank and the gym's board, no Worldwide; no gym (Omar), no Your Rank; the failed read's Try again.
- **Open:** item 38b (a person's profile with their stats, for a member with no gym too), planned when it is reached.
- (38a) **Kd's click-through passed**; he then ruled no Leaderboard tab without a gym. Built, tests 90 of 90, walked
  on his phone (Omar: Badges and Challenges only; Zed: all three), and his second click-through passed. Master taken in
  (54h, the calf raises); merged on his "merge", PR #741.
- **Next in feature folder 2:** 40e (walks, rides, swims and sports through Health Connect) or 36 (the weekly plan), in
  the order Kd gives.

Item 38's whole line before 2026-12-04: 38. [ ] **The global board** (its reminders moved to item 19e on 2026-11-05):
last, as Kd ruled on 2026-11-01 (`rulings/2026-11-01-17c-ii-a.md`): Active days and Running, the server's checks, a
stranger's profile, and follow requests for somebody who chose Hide me, seen from outside their gym; Follow with
Followers and Following counts everywhere, gyms included (`rulings/2026-11-01-17c-ii-b.md`). It waits for items 18, 37,
53 and 64.

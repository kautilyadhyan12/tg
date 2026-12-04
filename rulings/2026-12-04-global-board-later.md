# Rulings · 2026-12-04 · 38a, the global board waits for users (feature folder 2)

What was done: `handoff/2026-12-04-global-board-later.md`.

## Product direction

- 2026-12-04 · **The global board and the global rank wait until the app has users: kept, not deleted, and not shown.** Kd: *"i have decided to not build the rank and leaderboard one the global one for now and have decided to build it later when users come not deleting it but will not be shown"*. Stage 5 item 38 leaves feature folder 2's list for the list after launch. This replaces the line of 2026-11-01 (`rulings/2026-11-01-17c-ii-a.md`) that built it last before launch.
- 2026-12-04 · **Follow waits with it.** Asked whether Follow (a Follow button, Followers and Following counts, follow requests; `rulings/2026-11-01-17c-ii-b.md`) waits too, or becomes a job of its own now, Kd: *"A (I recommend this): Follow waits too"*.
- 2026-12-04 · **A person's profile with their stats is still to be built, for a member with no gym too.** Kd: *"a user profile with their stats will be there even or indivisual memebr will build ot, so only do the remove work"*. Read by the terminal as: the profile stays on the list as its own job (38b), planned when it is reached; this job only hides.
- 2026-12-04 · **Go.** Kd: *"go"*, at Opus 5.5 xhigh (high recommended and said).

## The phone app

- 2026-12-04 · *The terminal's own, his to overrule:* one switch, `WORLDWIDE_SHOWN` (`apps/mobile/src/screens/achievements/achievementsRules.ts`), hides the Leaderboard tab's "Worldwide · Coming soon" and the Dashboard's Your Rank box for somebody with no gym (Challenges and Latest Badges stay in that row). A Leaderboard tab whose gyms could not be read says "The leaderboard couldn’t load." with Try again, where before it showed only Worldwide.
- 2026-12-04 · **Somebody with no gym sees no Leaderboard at all until they join a gym or studio; once the worldwide board is built, individual members see it too.** Kd, at the click-through: *"passed , but i think a indivisual user no leaderbard is needed to show only if they join a gym or studio and when we add leaderbaord later then will show for indivisual users as well"*. Achievements shows Badges and Challenges only for them; this replaces the terminal's line "You haven’t joined a gym or studio yet." on the tab. A read of the person's gyms that failed keeps the tab, so its Try again is there.
- 2026-12-04 · **Click-through passed** (before the tab was hidden). Kd: *"passed"*.
- 2026-12-04 · **Click-through passed again, with the tab hidden, and merge.** Kd: *"passed merge"*; asked first whether it needed a review: no, a screen job (CLAUDE.md §2).

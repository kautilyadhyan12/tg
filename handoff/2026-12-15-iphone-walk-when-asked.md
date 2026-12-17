# 2026-12-15 · The iPhone walk only when asked (feature folder 1, branch `iphone-walk-when-asked`)

- **Why:** Kd asked whether the walk after every merge was worth its time. Measured on GitHub's record of 2026-12-10 to
  12-15: 28 merges of jobs other than iPhone ones, 26 walked, about 91 minutes from merge to end (the middle one), 58 hours
  of Macs; 14 of the 28 changed nothing in the phone app's own code; the Duo's part started 23 times and never passed. The
  failed parts' logs and the jobs' handoffs name no fault of the app: the walker's sign-in, its presses, a time limit, no Mac.
- **Built:** `walksAfter` (`apps/mobile/walk/afterMerge.mjs`) says yes only to a start by hand that is not the proof videos;
  `iphone.yml` no longer reads a merge's message, and its queue is the branch and what was asked. CLAUDE.md §4 says when a
  terminal asks for the walk.
- **Size:** a change to the checks alone: it touches nobody and no screen, so no review round.
- **Verified:** the new tests red on the old rule (5 of 42), then `iphoneWalk`, `iphoneCheck` and `iphoneVideos` 98 passed, 4 skipped
  (the Mac's own); mobile tsc and eslint exit 0; it merges with 41b-iii's branch (f9afbd2) with no clash (`git merge-tree`).
- **Open:** twice the walker did not find setup's first question (`setup-goal`: the largest text at 28a's merge, run
  48999604689; the small iPhone at 21e-iii-walk's, run 49260058785). The cause is not known: the next iPhone job looks.
- **Also open:** KWAZO Pro's page is not in the walk's list; it goes in before the next build for testers or Apple.
- **Beside 41b-iii** (feature folder 2, open): it changes other lines of `iphone.yml` and `iphoneWalk.test.ts`; its
  `iphones.json` was left to it.

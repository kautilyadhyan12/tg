# 2026-12-28 · Camera jobs and page jobs (exercise folder 1; branch `camera-and-page-jobs`)

- **Why:** Kd saw every exercise job put the app on the phone and walk each page, and asked whether that was wrong. Read from the
  records of the two jobs open that night: 54n-iii (2 exercises) 4 h 25 min so far, 126 min of it the camera's work, 104 min the
  pages, the pictures, the app on the phone and a walk not yet finished; 54t-iii (4) 4 h 14 min, 130 min the camera's, its walk not
  begun. The five Library jobs 65c to 65g made 63 pages for 9 to 17 minutes of their terminals' time each. **Ordinary** (a check and
  the rulebook; no screen, no server, nobody's data), on Fable 5.2 at Kd's go.
- **Built:** `apps/mobile/test/waitingForPage.ts` (the waiting list and a new movement's free exercise, both empty today);
  `finishedExercise.test.ts` holds them to the disk; CLAUDE.md §2.1 and §4 "Exercises"; spec Part 2 §12.4, where each part of the
  list says which job makes it and the camera job's short look on the phone is a part; two lines in ROADMAP (54 and 65).
- **Worst thing:** a member opens an exercise whose page is half made because the waiting list let it through; first in the test.
- **Verified (laptop):** the check 32 of 32 with all 77 camera exercises whole; `formReport.test.ts` 123 of 123; the phone app's
  typecheck; lint on the three files.
- **Broken on purpose, each red, then put back:** the decline fly's page taken away and not named as waiting; named as waiting
  with its line still naming the Library exercise; its page back while still named. Left as a camera job leaves it (no page, named,
  `libraryId: null`) the check is 23 of 23, and of the twelve app test files that join the camera to the Library ten pass; the six
  red tests in the other two each name the decline fly in a table or a count kept by hand, which a new exercise is not in.
- **Built in a copy of its own** (`D:\Projects\ai-home-gym-pagesplit`, a worktree), since 54t-iii was open in exercise folder 1;
  this folder's installed packages were linked in, the copy's own `shared` and `movement` code read. GitHub's run is the one from zero.
- **Not caught by any check:** a terminal that does not say how many exercises wait. Nothing forces a page job but that line (no
  number, Kd's choice). A line of `FREE_EXERCISE` taken out once a starter is marked: by rule a line is never taken out. Its honest
  size: about 40 to 70 minutes off a job like 54n-iii, measured on that one job.
- **Both exercise folders' `FOLDER.md`** (not in git) say the same, each from the day ROADMAP on `master` has this job's lines.
- **Next in this folder:** 54t-iii's walk and merge, with its own pages; then 54u, the first camera job.
- **Round one** (a fresh terminal, 2026-12-28): no Critical or High, eight Lows, each fixed, so no re-check. An exercise Kd rules
  counted by hand can wait with no page (L1). A hold, which has no camera file, waits by its line's `key`, and a line with no camera
  file and no page that nobody named is red, but the four that were in Try the camera alone before that day: the plain lunge, sit-up
  and hip thrust, and the L-sit (L2). Another exercise of the movement marked free is red (L3). The form report's test of real sets
  found a movement by its Library page and skipped one that waits: it reads by the camera file now (L4; the chest fly left waiting,
  122 tests as it was and 123 as changed; on `master` as it is, the same 123 by name). The check's rules read a `World` and are tried
  on made-up states: four rules turned round, each red, where all four had stayed green (L8). Three wordings (L5 to L7).
- **Merged** 2026-12-28 (PR #929), on Kd's "merge". The iPhone app's quick check was still waiting for a Mac; it is not one of the six.

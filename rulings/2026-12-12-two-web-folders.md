# Rulings · 2026-12-12 · two web folders on the second laptop (a setup terminal, the web folder)

What was done: `handoff/2026-12-12-two-web-folders.md`. No code.

## How work is done

- 2026-12-12 · **The web is built in two folders on the second laptop.** Kd, in the web folder after Q11: *"need to have two
  folders to the web jobs so do the spliting make sure there is no clash"*, then *"go"* on the plan below. On 2026-12-10 he had
  asked about a second web folder and kept one (*"leave it keep one folder"*); this replaces that. The second web folder is
  `C:\Projects\ai-home-gym-2`, a git worktree of the web folder, `C:\Projects\ai-home-gym`.
- 2026-12-12 · **Who builds what** (the terminal's split; Kd's go): the web folder, the website and payments: Q4 (with Q5; it
  waits for the website's final address) → Q6 → Q7 (with M11) → Q8 (after 18f), Q13-a to Q13-d when Kd names them, then the
  rest of its list as before (18f, the money passes, item 29's passes, Going online). The second web folder, messages,
  invitations and plans: 28a → 28b (with 28c) → 14e-ii → 24b (once Stage 5's items 36 and 60 are built). Item 28 is built
  beside item 29 now, not after it: this replaces "item 29 is built first, then item 28" of
  `rulings/2026-12-08-q-join-page-and-card.md`; item 29's jobs keep their order in the web folder.
- 2026-12-12 · **No clash, in four rules** (the terminal's own; Kd's go): different parts of the app, and before each plan a
  terminal looks at what the other folder is changing; each folder its own database, Redis number and addresses, and Square in
  the web folder only; heavy steps take turns (`C:\Projects\tools\turn.ps1`): a typecheck, a lint, tests, an install, a build,
  a walk or Kd's click-through, one folder at a time and only with 3 GB of memory free, while writing code never waits; merging
  one at a time, the folder that merges second taking `master` in and mending a clash (CLAUDE.md §2.7 and §8).
- 2026-12-12 · *The terminal's own, Kd's to overrule:* a job Kd places later goes to the folder of its area; item 26 (KWAZO on
  every screen), when Kd places it in either folder, stops the other folder taking a new job until it merges. A folder whose
  list has nothing ready says so and stops, never taking the other's.
- 2026-12-12 · *The terminal's own, Kd's to overrule:* the second web folder's console is at `http://127.0.0.2:5185`, not
  `localhost`, so that signing in there never replaces the web folder's sign-in in Kd's browser (a browser keeps sign-in
  cookies by address, not by port).

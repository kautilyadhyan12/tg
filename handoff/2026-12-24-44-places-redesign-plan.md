# Handoff · 2026-12-24 · 44, the Places tab redrawn, and the camera screen's new look: the plan (feature folder 2; a planning terminal; branch `44-places-redesign-plan`)

Kd's decisions and the terminal's own: `rulings/2026-12-24-44-places-redesign-plan.md`. No code, no test, no package, no money.

- **Why:** Kd found the Places tab crowded and plain after 43e and 43f, then the camera's tracking screen generic. Planned
  and drawn on Fable 5.2 over three days, a page at a time, each for his "passed".
- **Done:** every screen of the tab drawn with its scenarios, read from the code, in feature folder 2's
  `reviews/2026-12-22-gym-tab-drawing/` (not in git): one `.py` for each page, `kit.py` for what they share, `logos.py`
  for a business's circle. The camera's four pictures are in `reviews/2026-12-24-camera-drawing/` (`live.py`). ROADMAP
  item 44 in four jobs and 53p; a brief for each in `reviews/44-briefs/` (`RULES.md` first).
- **The jobs:** 44a (feature folder 2, first), 44b (feature folder 2), 44c and 44d (feature folder 1), 53p (exercise
  folder 1). 44b and 44c can be built side by side once 44a is on `master`; 44d is last.
- **For every builder:** nothing a page does changes; a brief lists the few things that work differently, each with his
  yes. Pictures he refused are still in the drawing folder (`gym.png`, `inside-a.png`, `inside-b.png`, `classes-a.png`,
  `classes-b.png`, `membership-all/busy/look.png`): the briefs name the ones to open.
- **Found while drawing, for 44a:** a business already has a logo (`packages/shared/src/gymPage.ts`), served to staff and
  on the published page; the phone is sent none. For 44d: there is no picture of a person anywhere in the app today.
- **For 53p:** today's phone pictures are `today-1.png` and `today-2.png`. The box round the person is drawn by the
  phone's own code (`apps/mobile/modules/pose-camera`), so its thickness is a change there, on Android and iPhone.
- **Not drawn:** a tablet or an opened folding phone; each builder fits its pages to CLAUDE.md's four shapes.
- **Parked, not passed:** three pictures of the Dashboard and the screen after a workout under the new rewards rules
  (`reviews/2026-12-23-rewards/rewards-*.png`), drawn on a misreading of his "go".

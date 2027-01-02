# Handoff · 2026-12-27 · the screen sweep: the console used as a person would, and its fixes planned (the web folder; a planning terminal; branch `screen-sweep-plan`)

Kd's decisions: `rulings/2026-12-27-screen-sweep.md`. No code, no test, no package. Looked at and planned on Fable 5.2 (Kd's setting).

- **Why:** Kd found the console good-looking but doubted that a person new to it could find their way, read its words, or press its small buttons.
- **Done:** six sittings in Chrome on this folder's local copy, with a real mouse and keys, at 1366 × 609, at phone size and at 24 device shapes, in a business made that day and in a busy one. 67 findings; two of them (J1, J2) are Kd's own. `docs/design/console-sweep` holds `findings.md`, `plan.md` and the picture Kd approved (`approved-look.html`, with `sell-today.png`). ROADMAP Stage 2 items 33 and 17j and the web folders' line in Stage 2's header.
- **The worst found (H1):** on Sell at Kd's window size the payment method is below the Take payment button and below the window, so one press records any sale as cash. Measured in an Indian business and in a United States one. It is 33a, built first.
- **Verified:** by script, each of the 67 findings is named under a job of the plan; the folder's git status was clean after each sitting.
- **Not pressed:** a card payment (it needs Square's test mode and Kd's own say) and signing a membership agreement on the screen.
- **Not measured:** the approved picture's new colours against the 7 to 1 rule; 33b's test does it before a page uses them.
- **Next** (Kd placed them first in the web folder's list): "build the next thing" in a new terminal there takes 33a, then the first of item 33 not ticked whose needs are met, then 17j, then 30d and the rest of the list. None waits for the second web folder's 32a-i (pull request #920, built): it merges after them and mends the clash (Kd).
- **On the web laptop only, not in git:** the pictures (`reviews/screen-sweep-pics`) and the tool that drove Chrome (`apps/api/.cost/sweep`).

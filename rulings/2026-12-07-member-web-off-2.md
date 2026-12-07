# Rulings · 2026-12-07 · The member-only files deleted (ROADMAP Stage 4 item 29b)

What was done: `handoff/2026-12-07-member-web-off-2.md`. Part 2 of `rulings/2026-12-07-member-web-off-1.md`.

## Sign-in and accounts

- 2026-12-07 · **Part 2's plan, as sent** (Kd: *"go"*): delete every website file no console or kept page uses, found by
  following every import; the 16 libraries only they used leave the website; the security policy loses the camera
  downloads and the run pages' address search; the privacy policy loses OpenStreetMap and LocationIQ and its "workout you
  are building" line; workouts a browser had not yet sent are dropped (before launch: test accounts only).

## The terminal's own, Kd's to overrule

- 2026-12-07 · **The privacy policy's browser storage line** now names what the kept pages keep: "such as your recent
  searches, the menu sections you have folded, the notices you have closed, and the page to return to after signing in."
- 2026-12-07 · **The website's own pass test moved to the desk** (`apps/web/src/pages/checkin/phonePass.test.js`): the
  desk's reader reads back the phone app's pass, since the website no longer draws one.
- 2026-12-07 · **Left as found**: the console still asks for join codes and gets "Gone" (switched off in ROADMAP 3c, not
  deleted); Zod's check for `Function('')` is refused by the page's policy on every page, caught by Zod, as on `master`.

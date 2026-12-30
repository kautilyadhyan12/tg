# Handoff · 2026-12-30 · 21n put after the stores' release (feature folder 1, branch `21n-after-release`)

- **Why:** Kd's decision (`rulings/2026-12-30-21n-after-release.md`). 21n-i was planned, he said "go", and he moved it before any code. Records only.
- **The plan stands** (`handoff/2026-12-27-21n-plan.md`), checked against `master` at 408ab216, 36 merges later: Inter still comes from its index
  (18 files, 4 used), `inlineRequires` is still false, the website payment code is still required. No new package, and no new line that runs as a file loads.
- **The app has grown:** `apps/mobile/assets` 12.16 MB at build 506302, 13.21 on 27 December, 15.03 now (medals, coach's voice, bands). So the 55.6 MB
  download is of the older build, and the 3 MB saved about gives back that growth. No built file was measured.
- **Never measured, and first:** how long KWAZO takes to open on Kd's phone. Offered as ten minutes on the app he has, with no build; not done.
- **What must run at the start:** `startPushTask` and `startRunTask` (`index.ts`), and one more, the tap listener at `notifications/phone.ts:231`,
  which runs only because `App.tsx` loads that file.
- **Two things that undo the lazy setting, read and not tried:** `TABS` in `App.tsx` names all five tabs' screens as it loads, so all five load; and
  `packages/shared/src/index.ts` is 193 `export *` lines, so asking it for one name loads them all.
- **For step 4, instead of rewriting the imports of some 290 phone files:** a small Babel step for the bundler alone, which sends each name to its own
  shared file as it builds (what Next.js calls `optimizePackageImports`). No clash with the other folders, and a later page gets it by itself. Not tried.
- **Its plan settles, since members will have the app by then:** testers get that version first, and members after them.
- **Next in this folder:** 10a, the speed test of the ten website styles, which comes before the live server's next update; its steps are at the end of
  `handoff/2026-12-23-q13b.md`.

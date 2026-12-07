# 2026-12-07 · The member pages leave the website, part 2: the member-only files deleted (the web folder; branch `member-web-off-2`)

- **Why:** part 2 of ROADMAP Stage 4 item 29 (`rulings/2026-12-07-member-web-off-1.md`, `-2.md`). **Risky** (sign-in,
  the policies). No server change, no migration, no new package, no money.
- **Worst thing, first test:** a console or kept page loses a file, a library or a picture it uses.
  `apps/web/src/websiteFiles.test.js` follows every import from `index.html`, `home.html` and `vite.config.js` (412 files)
  and fails by name on a missing file, a library not in the website's package list, or a picture missing in `public/`.
- **Deleted:** 442 files: 145 code files, 73 tests, 211 public files (343 MB, the camera model with them), 13 web tools;
  16 libraries (the lockfile loses 317 entries, gains none). The root harnesses lose their web mutants.
- **Changed:** the security policy (no WebAssembly, no jsDelivr, Google or address search); the privacy policy and
  Washington's page (no OpenStreetMap or LocationIQ; the storage line); the phone's store sheet list. The desk's tests
  read the phone app's pass (`phonePass.test.js`, moved from the website's pass test).
- **Verified:** 15 web test files (528 passed), the api's three legal files (55), the phone's pass and store sheet tests
  (52 passed; 1 red here only, this laptop has no `expo-camera`); tsc and eslint clean (shared, api, web, phone files);
  check-harnesses 15 .mjs; the build: 9.4 MB, 58 files. Three breaks, each red by name and put back: postsView.js
  deleted, jsqr off the package list, the sign-in picture deleted.
- **Walked** on the BUILT site (`apps/api/.cost/member-web-off-2/walk.mjs`, untracked): part 1's walk, plus a front desk
  paired and its camera on, the six legal pages, Square's card box tokenizing a practice card and Cloudflare's check
  passing, under the built policy. Policy refusals: only Zod's caught `Function('')` probe (`rulings/`).
- **Open:** round one of the review (`reviews/member-web-off-2-1-review.md`). **Next:** the feature's two extra passes.

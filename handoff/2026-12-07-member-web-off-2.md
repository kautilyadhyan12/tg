# 2026-12-07 · The member pages leave the website, part 2: the member-only files deleted (the web folder; branch `member-web-off-2`)

- **Why:** part 2 of ROADMAP Stage 4 item 29 (`rulings/2026-12-07-member-web-off-1.md`, `-2.md`). **Risky** (sign-in,
  the policies). No server change, no migration, no new package, no money.
- **Worst thing, first test:** a console or kept page loses a file, a library or a picture it uses.
  `apps/web/src/websiteFiles.test.js` follows every import from `index.html`, `home.html` and `vite.config.js`, and
  robots.txt and the sitemap (413 files), and fails by name on a missing file, a library not in the website's package
  list, a file named by its address missing in `public/`, or an address built from pieces.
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
- **Round one** (a fresh terminal, `reviews/member-web-off-2-2-findings.md`): nothing Critical or High; four Lows and
  three weak tests, all fixed (66789a13b, d289025c7, 86b254895). The worst-thing test now reads the front page's share
  picture, robots.txt and the sitemap, every address with a file ending, and refuses one built from pieces; the policy
  test checks no public host or bare scheme may run, style, frame or be fetched; each was shown red. Dead code (My gyms'
  picker memory, per-person storage helpers) and notes pointing at deleted files are gone.
- **Re-check** (the same terminal): every finding closed, nothing Critical or High open. Two Lows, fixed with no
  further re-check (ad38e2a93): an address joined with `+`, starting with `${…}` or carrying `?…` is caught too, each
  shown red; the movement script's note names only the confidence.
- **Click-through** passed (Kd, on the built site). **Merged** 2026-12-07 (PR #762), on Kd's *"merge"*, once GitHub's
  checks were green; ROADMAP Stage 4 item 29b. Its long ROADMAP line: The member-only files deleted: the files no console
  or kept page uses, counted again at its plan; the shared ones stay. **Next:** the feature's two extra passes over 29.

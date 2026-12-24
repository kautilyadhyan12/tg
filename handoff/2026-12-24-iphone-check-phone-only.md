# 2026-12-24 · The iPhone build only at a phone change (web folder)

- `.github/workflows/iphone.yml`: `packages/shared/**` is out of both lists that start it (a pull request's and `master`'s).
  Held by `apps/mobile/test/iphoneCheck.test.ts`, red before the change.
- Why: of the last 60 merges 48 started it, 11 of them for the shared folder and nothing of the phone's.
- What is left to the next phone change: a fault in the shared code that shows on an iPhone alone.
- Q13-c's own iPhone build on `master` (`5a1c64110`) was cancelled on Kd's word: GitHub had no Mac for it, and it never
  started. The last one to pass on Q13-c was `1ad9a06ff`; its later commits changed the website and the server.

# Rulings · 2026-12-24 · The iPhone build only at a phone change (web folder)

What was done: `handoff/2026-12-24-iphone-check-phone-only.md`.

## How work is done

- 2026-12-24 · **A job that changes `packages/shared` and nothing of the phone app no longer starts the iPhone build** (Kd,
  after Q13-c, a website job, waited for GitHub's Mac: *"why are these web job even need iphone job ?"*; offered the change
  with its risk, *"stop this and q13c waiting for mac"*). The phone's own tests still run at such a change, and the next
  phone change builds the shared code too. Carries on `2026-12-16-41j-i.md`'s "stays at every phone change".

# Rulings · 2026-12-15 · The iPhone walk only when asked (feature folder 1)

What was done: `handoff/2026-12-15-iphone-walk-when-asked.md`.

## How work is done

- 2026-12-15 · **No merge to `master` starts the iPhone walk any more; the quick check (the app builds and opens) stays at
  every phone change** (Kd: *"after each job merge there is iphone walk , and it is taking a lot of time , should we do that
  or we should only do it after iphone job"*; shown what the walks after merges had cost and found, and the list below, he
  said *"go"*). Amends "The automatic iPhone walk at a merge to `master` stays for every job but an iPhone job's"
  (`2026-12-10-41b-ii.md`). A terminal asks for the walk, and reads it:
  - on an iPhone job's branch, before it merges, as before;
  - on the branch of any other job that changes sign-in or the bottom menu, or adds a phone package, once, before it merges;
  - on `master`, before any build goes to testers or to Apple, always. The terminal sending the build first adds to the
    walk's list every screen built since the last one: the walk visits a fixed list, and KWAZO Pro's page is not in it.
- 2026-12-15 · *The terminal's own, Kd's to overrule:* while the iPhone Duo is marked owed (`apps/mobile/walk/iphones.json`;
  41j's, by 41b-iii), a walk is asked for without it, unless the job is the Duo's: `-f iphone=small,large,largest-text`.

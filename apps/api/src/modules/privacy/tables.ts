// THE COMPLIANCE ARTIFACT — Part 4 §5.2's Day-14 delete list.
//
// This file exists to be read top-to-bottom against the spec at review time
// (Part VI step 5). Everything else in this module is mechanism; this is the
// claim about what the product deletes. §5.2 verbatim:
//
//   "Day 14 job, in one transaction per user: delete meal_logs(+corrections),
//    dishware, coach threads/messages, runs/saved_routes/schedules,
//    body_measurements, workout_templates, workouts(+sets CASCADE),
//    user_achievements, streaks, challenge_participants, auth_identities;
//    anonymize `users` row to a tombstone ... scrub display_name from
//    `leaderboard_snapshots.entries`; keep org_daily_stats, audit_log, and
//    paid invoices for statutory tax retention."
//
// WHY THE LIST IS THE ONLY MECHANISM: §5.2 ANONYMIZES the users row rather
// than deleting it ("row kept so FKs from audit/invoices resolve"), so
// `ON DELETE CASCADE` from users NEVER FIRES on account deletion. The
// cascades below are the intra-list parent→child ones (workouts→sets etc.),
// which do fire because their parents really are deleted. This was the
// correction recorded at DECISIONS 2026-07-15 (onboarding-storage), whose
// plan had assumed the FK cascade collected everything for free.
//
// These lists DO NOT generate SQL. modules/privacy/repo.ts issues literal
// DELETE statements, because a table name is an identifier and cannot be
// parameterised, and because this repo has no dynamic-identifier precedent
// in `src` (T3 F9 — the sentence said "anywhere" and was false: two TEST
// files use sql(t) over a frozen const array). Drift between these lists and
// those statements is caught by the test that asserts EVERY table below
// holds zero rows for a purged user — a forgotten DELETE fails there
// regardless of how the statements are written.

/** Deleted directly, keyed on their own `user_id` column. */
export const DIRECT_DELETE_TABLES = [
  "meal_logs", // §5.2 "meal_logs(+corrections)"
  // The ids of meals the person removed (migration 0169, ROADMAP Stage 5 32b-i): kept so a late
  // save from the phone cannot bring a removed meal back. Their own record, deleted and exported.
  "meal_removed_ids",
  // Each Change email, kept for the 14 days its Undo link works (migration 0218): the person's own
  // addresses, deleted and exported (the link's hash and the note's tries are left out of the export).
  "email_changes",
  // Each time Kd blocked the person (migration 0305, 14e), with his own note: deleted; exported without the note, which is his.
  "person_blocks",
  "user_dishware", // §5.2 "dishware"
  // Foods the person kept from a pack's label (ROADMAP Stage 5 33b-iii-c): their own record, deleted and exported.
  "member_label_foods",
  // §5.2's "coach threads/messages": those tables were dropped with the coach (ROADMAP 9b).
  "runs", // §5.2 "runs/saved_routes/schedules"
  // The ids of runs the person deleted (migration 0222, ROADMAP Stage 5 37c-i), on meal_removed_ids'
  // footing: their own record, deleted and exported.
  "run_removed_ids",
  // The running questions' answers (migration 0230, ROADMAP Stage 5 37d-i): their own, deleted and exported.
  "run_plans",
  // Suggested or My plan, and the person's own week of runs (migration 0232, 37d-iii-b): their own, deleted and exported.
  "own_run_plans",
  // The day each gym's run plan first reached the person (migration 0252, 37w), from which its weeks count:
  // their own, deleted and exported.
  "gym_run_plan_starts",
  // The person's own maximum heart rate (migration 0238, 37f-ii-a): their own, deleted and exported.
  "user_heart_max",
  // Kd's own number of meal scans or route plans a day for the person (migration 0226): emptied for good by 0303 (Kd,
  // 2026-12-29). Dropped, with its lines here, in `repo.ts` and in `exportRepo.ts`, by the first migration written once the
  // online server runs 0303 or later: until then its version reads the table at every plan check while a migration runs.
  "usage_limits",
  // The admin door's password hash (migration 0226, 14a-i): deleted, never exported.
  "admin_passwords",
  // The minutes the app was open each day, and each meal scan and route plan used, with when
  // (migration 0227, ROADMAP Stage 2 item 14a-ii): about them, so deleted and exported.
  "app_minutes",
  "metered_uses",
  // Each extra photo scan used, beside its metered_uses row (migration 0280, ROADMAP Stage 5 21i-i): on that row's
  // footing, deleted and exported. The packs bought (`scan_packs`) are kept, below.
  "scan_pack_uses",
  // The random id RevenueCat knows the person by, and when it last answered about them (migration 0297, ROADMAP Stage 5
  // 21e-v): theirs, deleted and exported. The purge asks RevenueCat to delete its record by it first (`purge.ts`).
  "store_people",
  // The person's steps each day, as Google Health Connect totalled them on their phone (migration 0258, ROADMAP Stage 5
  // 40b): their own, deleted and exported.
  "step_days",
  // Gym workouts from a watch, as Google Health Connect held them on their phone, and the ids of those they deleted with
  // their times (migration 0262, ROADMAP Stage 5 40d): their own, deleted and exported.
  "app_workouts",
  "app_workout_removed_ids",
  // Each sign-in kept with its internet address and device, and the one-time links (password, undo):
  // revoked at Day 0, deleted here (ROADMAP Stage 5 21b-i: the privacy policy says they go with the account).
  "refresh_tokens",
  "one_time_tokens",
  // The browsers the account has used and each new sign-in alert (migration 0267, Kd 2026-12-06): about the person's
  // sign-ins, so deleted with the account, as its sign-ins are.
  "known_browsers",
  "sign_in_alerts",
  "saved_routes",
  "run_schedules",
  "body_measurements",
  // The ids of body measurements the person removed (migration 0205, ROADMAP Stage 5 35c-ii), on
  // meal_removed_ids' footing: their own record, deleted and exported.
  "body_measurement_removed_ids",
  "workout_templates",
  // A person's saved workouts, and the ids of the ones they deleted (migration 0245, ROADMAP Stage 5
  // 61c), on meal_removed_ids' footing: their own, deleted and exported. Their sets go by cascade, below.
  "saved_workouts",
  "saved_workout_removed_ids",
  // The sets, reps or time, weight and rest the person set for each exercise on its page (migration 0253,
  // ROADMAP Stage 5 63g): their own, deleted and exported.
  "own_exercise_sets",
  "workouts", // §5.2 "workouts(+sets CASCADE)" — sets go by cascade, see below
  "user_achievements",
  "streaks",
  "user_xp", // Kd-authorised XP store (DECISIONS 2026-07-24). Game state like
  // its siblings streaks/user_achievements above — deleted on purge, exported
  // by derivation. Not in §5.2's prose (the table postdates the spec), the
  // same footing as user_fitness_profiles below.
  "challenge_participants",
  "auth_identities",
  "user_fitness_profiles", // NOT in §5.2's prose — added by Kd ruling, below
  // The health screening (migration 0025, 2026-09-09): ONE yes/no and the
  // "check first" choice — no named condition, by Kd's ruling that day — but a
  // yes still says a person has SOME condition, injury or pregnancy, so it
  // stands on user_fitness_profiles' footing: deleted at Day 14 and exported.
  "user_health_screenings",
  // The rings' own numbers (migration 0032, 2026-09-17; ROADMAP 7a-iv-e): which
  // set of daily targets the person picked, and the calories and macros they
  // typed for themselves. Not health data in the health-screening sense, but a
  // person's own eating targets are their own data on `user_fitness_profiles`'
  // footing — deleted at Day 14 and exported.
  "user_nutrition_targets",
  // A person's goals (migration 0099; ROADMAP Stage 5 item 30a): their own, deleted at
  // Day 14 and exported.
  "user_goals",
  // A person's own diet plan (migration 0106; ROADMAP 34e-i): their own, deleted at Day 14
  // and exported.
  "diet_plans",
  // Which plan Recommended For You shows (migration 0200; ROADMAP 31f): the person's own
  // pick, deleted at Day 14 and exported.
  "recommended_choices",
  // The workout and meal reminders the person set (migration 0212; ROADMAP 19e-i): their own,
  // deleted at Day 14 and exported.
  "training_reminders",
  // Each day's food targets (migration 0110; ROADMAP 34f-i): their own, deleted at Day 14
  // and exported.
  "food_day_targets",
  // The weekly challenges picked for a person (migration 0111; ROADMAP 35b): game state
  // like streaks and user_xp, deleted at Day 14 and exported.
  "weekly_challenges",
  // The training days a week they had planned in each week they trained (migration 0307; ROADMAP 45a): as the
  // challenges above, deleted at Day 14 and exported.
  "training_weeks",
  // A member's reactions to their gym's posts (migration 0071; ROADMAP 19b-i): the
  // person's own taps, deleted at Day 14 and exported.
  "gym_post_reactions",
  // A member's reports of posts, and a gym's stop on their posting (migration 0072;
  // ROADMAP 19b-ii-a): about the person, deleted at Day 14 and exported.
  "gym_post_reports",
  "gym_post_stops",
  // The person's own picture, their reports of other people's, and a business where theirs is hidden (migration 0291;
  // ROADMAP Stage 5 44d): about the person, deleted at Day 14 with the picture's file, and exported. A report OF their
  // picture names them too, and is deleted with it.
  "user_pictures",
  "user_picture_reports",
  "user_picture_holds",
  // The phone's own number for each picture they have had (migration 0295): says nothing of what it showed, deleted at
  // Day 14, not exported (below).
  "user_picture_keys",
  // A member's reactions to comments and reports of them (migration 0179; ROADMAP Stage 5
  // 17e): as for posts, deleted at Day 14 and exported.
  "gym_post_comment_reactions",
  "gym_post_comment_reports",
  // Which new comments the person is owed, or was sent, as a phone notification (migration
  // 0196; Stage 5 18b-ii-b): about the person, deleted at Day 14, not exported (below).
  "gym_post_comment_notices",
  // Who a member has blocked on a gym's Updates (migration 0074; ROADMAP 19b-ii-b): the
  // person's own choice, deleted at Day 14 and exported without the other person's id.
  // A block OF the person by somebody else names them too, and is deleted with it.
  "gym_post_blocks",
  // Which of a gym's challenges a member joined (migration 0082; ROADMAP 19d-i): the
  // person's own choice, deleted at Day 14 and exported.
  "gym_challenge_people",
  // A gym's messages to the person in the app (migration 0088; ROADMAP 20a): about the
  // person, deleted at Day 14 and exported.
  "gym_member_messages",
  // The kinds of message a person switched off at a gym (migration 0092; ROADMAP 20f-i):
  // about the person, deleted at Day 14 and exported.
  "gym_member_messages_off",
  // A person's number in a challenge of the gym's own count, typed by staff (0082): about
  // the person, deleted at Day 14 and exported.
  "gym_challenge_scores",
  // The challenges they reached the number of, or finished in the first three (migration 0307; ROADMAP 45a): about the
  // person, deleted at Day 14 and exported.
  "gym_challenge_finishes",
  // Which team of a challenge a person is in (migration 0086; ROADMAP 19d-ii-a): about
  // the person, deleted at Day 14 and exported.
  "gym_challenge_team_people",
  // A member's own invite link at a business (migration 0117; ROADMAP 20e-ii-a): a random
  // code that stands for the person, deleted at Day 14 and exported.
  "gym_referral_links",
  // §5.2's Day-0 sentence already says "push tokens deleted", so clearing
  // them again at Day 14 is not a widening (R0.2) — it is the same
  // defence-in-depth as workout_sets. T3 F5 probe-confirmed that a row
  // present at Day 14 (Day 0 having failed, or a later writer) survived.
  "push_tokens",
] as const;

// user_fitness_profiles is REQUIRED here and is not in §5.2's own sentence:
// the table postdates the spec (migration 0006, PR #30) and holds age,
// gender and height — HEALTH DATA, sensitive under DPDP. (It held free-text
// medical notes too, until 0029 dropped that column with everything typed in
// it, RULINGS 2026-09-09.) DECISIONS 2026-07-15 records that it must be added
// to BOTH §5.2 lists, and the onboarding-storage card was merged on exactly
// that condition (DECISIONS 2026-07-16, "THE PROMOTION IS THE PRICE OF THE
// ACCEPT"). Its FK to users is ON DELETE CASCADE, which is defence in depth
// and NOT the mechanism — see the header.

// WORKOUT_SETS moved to CASCADE-collected (T3 round 3, F6). It carries a
// DENORMALISED user_id and an ON DELETE cascade from workouts. Round 1 gave
// it a standalone `DELETE … WHERE user_id = $1` as "defence in depth"; round
// 3 probed on Neon that this DESTROYED an active user's set whose workout was
// theirs but whose denormalised user_id happened to point at the purged user
// — a cross-tenant deletion (R3.2). The set's true owner is its WORKOUT's
// owner, and the cascade from workouts collects exactly that (probed:
// mislabelled set of an active user survives). So the direct delete is gone;
// the cascade is the whole, ownership-correct mechanism.

/** Collected by ON DELETE CASCADE from a parent above — they carry no OWNING
 *  `user_id`, so they CANNOT be safely deleted by user id (workout_sets has a
 *  denormalised one, which is exactly why deleting by it is a bug — F6).
 *  Verified against the migrations 2026-07-22 / probed 2026-07-23:
 *    meal_log_corrections.meal_log_id -> meal_logs      ON DELETE cascade
 *    workout_sets.workout_id          -> workouts        ON DELETE cascade
 *    saved_workout_sets.saved_workout_id -> saved_workouts ON DELETE cascade (0245, no user_id at all) */
export const CASCADE_COLLECTED_TABLES = [
  "meal_log_corrections",
  "workout_sets",
  "saved_workout_sets",
] as const;

/** Deleted by the person's EMAIL ADDRESS, not their id — tables with no
 *  user_id and no foreign key to users, which the automated FK walk below
 *  therefore cannot see. That blind spot is exactly how `sign_in_codes`
 *  (2026-09-07) shipped without a purge statement and was caught by review
 *  rather than by the suite: a code is sent to an address that may have no
 *  account yet, so the table is keyed on the address. §5.2 nulls the address
 *  at Day 14 precisely to remove it, so a row still holding it defeats the
 *  erasure. The purge test seeds a row here per fixture user and asserts it
 *  is gone; a table added here without a matching DELETE in repo.ts goes red
 *  there. */
export const ADDRESS_KEYED_PURGE_TABLES = ["sign_in_codes"] as const;
// Since 0206 a change-email code also holds the account's id (`sign_in_codes.user_id`), under the
// new address it was sent to; the purge deletes those by the id as well (repo.ts).

/** Every table that must hold NO row for a purged user. The union above —
 *  and the list the purge test asserts against, so a table added to either
 *  half is covered on the day it is added rather than the day someone
 *  remembers the test exists. */
export const PII_TABLES = [...DIRECT_DELETE_TABLES, ...CASCADE_COLLECTED_TABLES] as const;

// ── §5.2's OTHER list: the export ───────────────────────────────────────────
// "Export (the other DPDP right): a worker builds a JSON zip of every
//  user-owned table above + profile" — "above" being the DELETE list, so the
// two lists are deliberately the same set minus a stated exclusion. Keeping
// them in ONE file is the point: a reviewer can hold them side by side, and
// the export test FAILS if a table appears on neither, so adding a table
// forces a decision about both rights rather than only the one you were
// thinking about.

/** On the delete list but deliberately NOT exported, each with its reason.
 *  Kd-ruled 2026-07-23. */
export const EXPORT_EXCLUDED_TABLES = {
  // Device push credentials, not user content. A downloadable file containing
  // live push tokens is a spoofing vector, and they are already deleted at
  // Day 0 (users/repo.ts softDeleteUser), so a live user's export would be
  // handing out current device tokens for no user benefit. §5.2's wording
  // ("every user-owned table above") does cover them, which is exactly why
  // this exclusion is written down rather than silently applied.
  push_tokens: "device push credentials — exporting them is a spoofing vector, not user content",
  // The admin door's password hash (14a-i): a credential, never handed out in a file.
  admin_passwords: "a password hash — a credential, never content to hand out",
  // Sign-ins and one-time links (21b-i): credentials, never handed out in a file.
  refresh_tokens: "sign-in credentials — a file holding them could be used to sign in",
  one_time_tokens: "one-time link credentials — never content to hand out",
  // New sign-in alerts (0267): hashes of browsers' random keys, and each alert's link, which signs the account out.
  known_browsers: "hashes of browsers' own random keys, not the person's content",
  sign_in_alerts: "each holds its link's hash, which can sign the account out everywhere: a credential",
  // Only which of OTHER people's comments the phone was told of, and when: their ids, none of
  // the person's own words or choices (the comments themselves are in the export).
  gym_post_comment_notices: "a send queue of other people's comment ids, not the person's content",
  user_picture_keys: "random numbers the phone gave each photo it sent, not the person's content",
} as const;

/** Tables whose rows go into the user's export = the delete list minus the
 *  stated exclusions. Derived, never hand-listed, so it cannot drift from the
 *  delete side. */
export type ExportedTable = Exclude<PiiTable, keyof typeof EXPORT_EXCLUDED_TABLES>;

export const EXPORTED_TABLES = PII_TABLES.filter(
  // Object.hasOwn, not `in` (T3 round 2, F5): `in` walks Object.prototype,
  // so a table named `toString` would test as excluded and vanish from the
  // export. Unreachable today; the round-1 claim that F10 was "closed for
  // free" was true of EXPORT_READERS only, not of this test.
  (t): t is ExportedTable => !Object.hasOwn(EXPORT_EXCLUDED_TABLES, t),
);

// EXPORT_READERS is keyed by ExportedTable, NOT by `string` (T3 F3). With a
// string key the compiler cannot see a missing reader, so adding a table to
// the delete list — which by construction adds it to the export list — threw
// a plain Error at request time: a 500 on the DPDP export for EVERY user, the
// right dark app-wide, caught only by a test that CI does not run (D2).
// Typing the key moves that failure to `tsc`, which CI does run. It also
// closes the prototype hole in the old lookup (a table named `toString`
// resolved to Object.prototype's member instead of undefined).

// NOT EXPORTED because §5.2's list does not name them — RECORDED, NOT RULED
// (R0.2). These hold user-linked rows and are on neither §5.2 list:
//   gym_members · gym_staff · leaderboard_snapshots · api_cost_events ·
//   usage_daily · trace_samples · refresh_tokens · one_time_tokens
// Two are genuinely the user's own content and a reasonable person would
// expect them in an export — `gym_members` (their membership history) and
// `leaderboard_snapshots` (their name, rank and score). The rest are
// credentials (refresh_tokens, one_time_tokens — must never be exported) or
// operational/metering rows. This is the SAME gap already open on the delete
// side (see SPEC GAP 1 above); both are owed one Kd ruling, and ruling them
// TOGETHER is what keeps deletion and export symmetrical — which is the
// property that makes either list auditable at all.

export type PiiTable = (typeof PII_TABLES)[number];

// DELETE ORDER IS UNCONSTRAINED, verified rather than assumed: all 38 FK
// constraints in the migrations were parsed (2026-07-22). Nothing OUTSIDE
// this list references anything INSIDE it, and the only intra-list references
// are the ON DELETE CASCADE parent→child links (meal_logs→corrections,
// workouts→sets). So no statement can be blocked by a
// referrer, in any order.

// NOT DELETED, each for a stated reason (§5.2):
//   users                  — anonymized to a tombstone, row KEPT so FKs from
//                            audit_log/invoices resolve.
//   leaderboard_snapshots  — display_name scrubbed inside the jsonb entries.
//   org_daily_stats        — already aggregate, no PII.
//   audit_log              — kept; the actor is now a tombstone.
//   invoices               — statutory tax retention (India ~7-8y).
//   push_tokens            — already deleted at Day 0 (users/repo.ts).
//   gym_members            — already closed (removed_at) at Day 0.
//
// SPEC GAP, recorded and NOT acted on (R0.2). Tables that retain a link to
// a purged person which §5.2's list does not name. §5.1 gives the metering
// ones their own retention sweeps and classes trace_samples as an ops table
// (90d). Widening a deletion list on a chat's own judgment is exactly what
// R0.2 forbids, so this is a question for Kd, not a silent addition — but a
// list Kd is asked to RULE on has to be complete, or the ruling is partial:
//
//   one_time_tokens · refresh_tokens · gym_members · gym_staff ·
//   gym_join_applications · gym_attendance · gym_cheers · gym_nudges ·
//   gym_closures · gym_class_types · gym_class_sessions ·
//   api_cost_events · usage_daily · trace_samples · gyms.owner_user_id ·
//   subscriptions.owner_id · exercise_definitions.published_by
//
// `gym_closures.created_by_user_id` JOINED THIS LIST 2026-09-02, FOUND BY THE
// AUTOMATED CHECK BELOW ON THE DAY IT WAS WRITTEN — which is the argument for
// the check. It records WHICH PERSON declared a gym shut on a given date, the
// FK is ON DELETE no action like every other row here, and the opening-hours
// card that created it (DECISIONS :26812) enumerated nothing. Nobody read this
// file wrongly; nobody read it at all, because reading it was the mechanism.
//
// `gym_join_applications` JOINED THIS LIST 2026-08-19 with the waiting-room
// card (DECISIONS :11072). It belongs on exactly the same footing as
// `gym_members`, which is why it is filed here rather than ruled on by a chat:
// it holds a user_id, §5.2's prose names neither, and both are a person's own
// record of their relationship with a gym. Its Day-0 half IS handled — pending
// rows are set `cancelled` in `users/repo.ts` beside the membership close — so
// what is open is only the Day-14 question, identically to its sibling.
// RULE THEM TOGETHER: a ruling that purges membership history but leaves the
// applications that produced it is a partial answer, and the property that
// makes either list auditable is that deletion and export stay symmetrical.
//
// `gym_attendance` JOINED THIS LIST 2026-09-02, ONE CARD LATE AND FOUND BY A
// REVIEW RATHER THAN BY THE CARD THAT CREATED IT. It is the third member of the
// same family and the most sensitive of them: a membership says a person
// belonged to a gym, an application says they asked to, and attendance says
// WHICH DAYS THEY WERE PHYSICALLY IN THE BUILDING — a dated movement record,
// per gym. `0019_gym_attendance.sql` said "the DPDP cascade owns what happens to
// it", which was false in the one way that matters: §5.2 ANONYMIZES the users
// row rather than deleting it, so `ON DELETE no action` from `users` never fires
// on an erasure and the rows simply stay. Same footing, same open question,
// RULE IT WITH THE OTHER TWO — and note it is the one whose Day-0 half is NOT
// handled, since nothing closes or cancels an attendance the way a membership
// and an application are closed.
//
// `gym_cheers` JOINED THIS LIST 2026-09-04, ON THE DAY THE TABLE WAS CREATED
// AND BY THE CARD THAT CREATED IT — which is the first time that has happened
// here, and the whole point of the automated walk below. It carries TWO links to
// `users`: the member cheered and the staff member who pressed the button. The
// SECOND is the one worth naming, because a name-and-purpose scan slides past
// it — `sent_by_user_id` records WHICH PERSON sent an encouraging message to
// which member on which date, so an erasure that removed only the recipient's
// rows would leave the sender's record of them intact.
// Same footing as the three above, same open question, RULE IT WITH THEM. Its
// Day-0 half is NOT handled, like `gym_attendance`'s: nothing closes or cancels
// a cheer the way a membership and an application are closed.
//
// `gym_nudges` JOINED THIS LIST 2026-09-07, ON THE DAY THE TABLE WAS CREATED AND
// BY THE CARD THAT CREATED IT — the SECOND time that has happened, and the
// difference from `gym_cheers` is worth one sentence because it is the whole
// reason the list keeps growing by surprise: `gym_cheers` was a NEW SHAPE and
// this is a COPY of it, so the temptation is to assume a copy inherits its
// original's paperwork. It does not. It carries the same TWO links to `users` —
// the member nudged and the staff member who pressed the button — and
// `sent_by_user_id` is again the one a name-and-purpose scan slides past.
//
// AND IT IS MORE SENSITIVE THAN ITS SIBLING, WHICH IS NOT OBVIOUS FROM THE
// SCHEMA: a cheer records that somebody was doing WELL, a nudge records that a
// gym judged them to be DRIFTING AWAY. The rows are identical in shape and
// carry opposite inferences about a person, so an erasure that treated them as
// one kind of thing would be reasoning about the wrong one.
// Same footing as the four above, same open question, RULE IT WITH THEM. Its
// Day-0 half is NOT handled, like `gym_attendance`'s and `gym_cheers`'.
//
// THE LAST TWO WERE MISSED at first review and added after T3 F4. The
// enumeration method is why, and it is worth stating so the next person
// does not repeat it: the scan looked for FK constraints plus columns
// literally NAMED user_id. `subscriptions.owner_id` is POLYMORPHIC
// (`owner_type` in ('user','gym')) and carries NO FK, so it is invisible to
// both halves of that method; `exercise_definitions.published_by` is a real
// FK to users under a different name. A name-and-FK scan cannot see a
// polymorphic column — only reading the DDL can.
//
// ── THE LISTS ABOVE STOP BEING PROSE ───────────────────────────────────────
//
// Everything from "NOT EXPORTED because" down to here is a COMMENT, and a
// comment is not an instrument: `gym_join_applications` (2026-08-19) and
// `gym_attendance` (2026-09-02) both had to be noticed by a person, the second
// one a card late and by a reviewer rather than by the card that created the
// table. Twice is a class (:5348 rule 5), so the names are also written as an
// array below and a test walks the database against them: every column with a
// foreign key to `users` must be accounted for on THIS list or on
// `PII_TABLES`, and a new table joins one of them on the day it is created or
// the suite goes red.
//
// WHAT IT DOES NOT COVER, stated so nobody quotes it as more (:27659): it is a
// FOREIGN-KEY scan, so it is blind to exactly what the enumeration method
// below was blind to — `subscriptions.owner_id` is polymorphic and carries no
// FK — and blind to identity inside jsonb documents. It narrows the gap; it
// does not close it. **It decides nothing about deletion**: membership on this
// list means "recorded, and awaiting the one Kd ruling the SPEC GAP above
// asks for", never "ruled safe to keep".

/** Tables holding a user link that the Day-14 purge does NOT remove — the
 *  union of the three lists above, at table granularity, minus anything
 *  already in `PII_TABLES`. Deliberately hand-written and NOT derived: it is
 *  the claim a human made about each table, and deriving it from the database
 *  would make the test assert the schema against itself. */
export const USER_LINKED_NOT_PURGED_TABLES = [
  // Kept, each for a stated reason (§5.2), listed above.
  "users",
  "leaderboard_snapshots",
  "org_daily_stats",
  "audit_log",
  "invoices",
  // The SPEC GAP: recorded, not ruled (R0.2).
  "gym_members",
  "gym_staff",
  "gym_join_applications",
  "gym_attendance",
  // gym_attendance_removed (19a-iv) — a visit staff removed, kept with who removed it. On
  // gym_attendance's footing: the same dated record of a person at a gym, and the member
  // of staff who removed it.
  "gym_attendance_removed",
  // gym_staff_hours (32a-i) — the hours a member of staff worked, on gym_attendance's footing: the business's own
  // record, which an employer has to keep (spec Part 3 §19).
  "gym_staff_hours",
  // gym_staff_hours_approvals and gym_staff_hours_changes (32a-ii) — who approved those hours, and who added, changed or
  // removed some of them and why: part of the same record.
  "gym_staff_hours_approvals",
  "gym_staff_hours_changes",
  "gym_cheers",
  "gym_nudges",
  "gym_closures",
  // gym_member_list_uploads.uploaded_by_user_id — WHICH MEMBER OF STAFF UPLOADED
  // A MEMBER LIST (Part 3 §9.6), on gym_closures' footing: it is the gym's own
  // record of who changed its membership, and the only user link in the three
  // member-list tables. The list itself points at no user — an entry is a name,
  // an address and a phone number the GYM gave us about somebody who may never
  // have opened this app — so the entries and the list row are not on any of
  // these lists at all: they are not a person's own data to export or purge, and
  // what ends them is the gym closing (archiveSweep.ts deletes all three).
  "gym_member_list_uploads",
  // gym_checkin_devices.created_by_user_id — WHICH MEMBER OF STAFF ADDED A DESK DEVICE
  // (spec Part 3 §12.3), on gym_member_list_uploads' footing: the gym's own record of who
  // set up its front desk, set to NULL when that account is deleted.
  "gym_checkin_devices",
  // gym_class_types.coach_user_id, gym_class_schedules.coach_user_id and
  // gym_class_sessions.coach_user_id — WHICH MEMBER OF STAFF COACHES A CLASS
  // (Part 3 §13.3, migrations `0035` and `0036`), joined on the day the tables
  // were created and by the card that created them (the third time, after
  // `gym_cheers` and `gym_nudges`).
  //
  // **IT IS A LINK TO A WORKER, NOT TO A MEMBER, AND THAT CHANGES WHAT THE
  // OPEN QUESTION IS.** Every other gym row on this list records something
  // about somebody's own use of a gym — they belonged, they asked to, they came
  // in, they were cheered. This one records that a person was rostered to teach
  // a class, which is employment-shaped rather than health-shaped. It is still
  // a person's own data and still outlives their erasure, so it is recorded
  // here and RULED WITH THE OTHERS; it is flagged as different so a ruling does
  // not sweep a coach's rota into a decision made about attendance.
  //
  // **Its Day-0 half needs no handling, unlike `gym_attendance`'s**, and the FK
  // is why: both columns are `ON DELETE set null`, so a coach's row genuinely
  // deleted takes the name off the class and leaves the class standing. What
  // stays after an ERASURE is what stays for every row here — §5.2 anonymises
  // the `users` row rather than deleting it, so the FK never fires and the id
  // points at a tombstone.
  //
  // **`gym_class_schedules` WAS DELIBERATELY NOT HERE UNTIL `0036`** — the entry
  // read "it carries no user link at all. A repeat is a weekday, a clock time
  // and a window." That stopped being true the day a repeat gained its own
  // coach (RULINGS 2026-09-22: the repeat is the live answer, the class type is
  // the default it started from), and it is on the same footing as its two
  // neighbours: `ON DELETE set null`, so a coach genuinely deleted takes the
  // name off the repeat and leaves the repeat standing.
  // gym_class_sessions.covered_for_user_id and confirmed_by — whose class it was before somebody else took it, and who said
  // afterwards who taught it or that it did not take place (`0312`), on the same footing; `ON DELETE set null`.
  "gym_class_types",
  "gym_class_schedules",
  "gym_class_sessions",
  // gym_class_bookings.user_id — which classes a member booked, waited for, cancelled or
  // came to (Part 3 §13.4, migration `0075`). On gym_attendance's footing: the same dated
  // record of a person at a gym, kept as the gym's count of its classes and of a pack's
  // charges, and ruled with it.
  "gym_class_bookings",
  // gym_business_agreements.accepted_by — which owner accepted KWAZO's Business Terms and Data Processing Agreement
  // for a business, which versions and when (`0259`, Stage 4 item 15c). Kept on audit_log's footing: it is the
  // business's record of its contract with KWAZO, not the person's own data; deleted with the business. After an
  // erasure the link points at a tombstone and the console shows a deleted account.
  "gym_business_agreements",
  // owner_alerts.actor_user_id and stopped_by, owner_alert_emails.owner_user_id — the security email to every owner
  // about a change in the console (owner alerts, `0265`): who made it, in which browser, which owners it went to and
  // which one signed that person out. On audit_log's footing, as the business's own security record, and short-lived:
  // the worker deletes each alert, with its emails, 30 days after the change (OWNER_ALERT_KEEP_DAYS).
  "owner_alerts",
  "owner_alert_emails",
  // billing_checkouts.created_by — which member of staff pressed Subscribe for a gym
  // (migration `0041`). Kept on audit_log's footing: it is the gym's record of a
  // payment it made, not the person's own data; `ON DELETE set null` if the row goes.
  "billing_checkouts",
  // billing_plan_changes.created_by — who pressed Choose a bigger size (`0044`), on the
  // same footing as billing_checkouts above.
  "billing_plan_changes",
  // gym_leads.added_by — which member of staff added a lead (`0046`), on
  // gym_member_list_uploads' footing: the gym's record, and the lead itself is a
  // person the gym told us about, not an account. Deleted when the gym closes.
  // gym_leads.referred_by — the member whose invite link brought the lead (`0117`), on the
  // same footing: the gym's record of where a lead came from; `ON DELETE set null`, and a
  // deleted account's name is never shown (referrals/repo.invitersFor).
  "gym_leads",
  // gym_page_photos.added_by — which member of staff put a photo on the gym's page
  // (`0050`), on gym_leads' footing: the gym's record of its own page; `ON DELETE set null`.
  "gym_page_photos",
  // gym_page_coaches.staff_user_id — which member of staff a coach on the business's website is (`0276`, Q11), on
  // gym_page_photos' footing: what the business wrote about its own team, with that person's agreement, for its own page.
  // Shown only while they are on its staff and their account is active, so an erasure takes them off the website at once;
  // the business removes the row. A user row is never deleted, so its `ON DELETE cascade` is a backstop.
  "gym_page_coaches",
  // gym_posts.author_user_id and removed_by_user_id — which member of staff posted one of
  // the gym's Updates and who removed it (`0071`), on gym_page_photos' footing: the gym's
  // own announcement; `ON DELETE set null`, and a post whose author's account is not
  // active is shown under the gym's name. A post the person made as a MEMBER
  // (`by_member`, `0072`) is theirs, not the gym's: hidden from the day the account is
  // deleted, deleted at Day 14 with its photos by a statement of its own in `repo.ts`,
  // and exported (`exportRepo.ts`, `selectExportMemberPosts`).
  "gym_posts",
  // gym_post_comments.author_user_id and removed_by_user_id (`0179`), on gym_posts' footing: a
  // comment by staff is the gym's; a member's (`by_member`) is deleted at Day 14 by a statement
  // of its own in `repo.ts`, and exported (`selectExportMemberComments`).
  "gym_post_comments",
  // gym_events.created_by_user_id — which member of staff made one of the gym's events
  // (`0078`), on gym_posts' footing: the gym's own announcement; `ON DELETE set null`.
  "gym_events",
  // gym_challenges.created_by_user_id — which member of staff made one of the gym's
  // challenges (`0082`), on gym_events' footing: the gym's own; `ON DELETE set null`.
  "gym_challenges",
  // gym_meal_plans.written_by_user_id and changed_by_user_id — which member of staff wrote one of
  // the gym's meal plans and who changed it last (`0210`), on gym_events' footing: the gym's own;
  // `ON DELETE set null`, and a name is shown only for an account still in use.
  "gym_meal_plans",
  // gym_meal_plan_audiences.given_by_user_id: which member of staff gave one of the gym’s meal plans
  // to a group (`0213`), on gym_meal_plans’ footing: the gym’s own; `ON DELETE set null`.
  "gym_meal_plan_audiences",
  // gym_run_plans.written_by_user_id and changed_by_user_id, and gym_run_plan_audiences.given_by_user_id: who wrote,
  // changed and gave one of the gym’s run plans (`0251`), on gym_meal_plans’ footing: the gym’s own; `ON DELETE set null`.
  "gym_run_plans",
  "gym_run_plan_audiences",
  // gym_price_raises.raised_by: which member of staff raised a member's price (`0215`), on gym_events' footing: the
  // gym's own record of its prices; `ON DELETE set null`.
  "gym_price_raises",
  // gym_event_places.user_id — which events a member said they were coming to, waited for or
  // pulled out of (Part 3 §15.4, migration `0080`). On gym_class_bookings' footing: the
  // same dated record of a person at a gym, kept as the gym's count of its event, and
  // ruled with it.
  "gym_event_places",
  // gym_membership_word_links.linked_by — which member of staff linked one of the list's
  // membership words to a type (`0073`), on gym_leads' footing: the gym's record;
  // `ON DELETE set null`. Deleted when the gym closes.
  "gym_membership_word_links",
  // gym_trainers.user_id — a member of staff's personal-training hours (`0079`), on
  // gym_class_types' footing: a worker's rota, the gym's record; `ON DELETE cascade`.
  "gym_trainers",
  // gym_trainer_time_off.user_id and created_by — a member of staff's time off from
  // personal training and who wrote it down (`0081`), on the same footing; it goes with
  // the trainer's row, and `created_by` is `ON DELETE set null`.
  "gym_trainer_time_off",
  // gym_pt_appointments.trainer_user_id, booked_by and marked_by — which member of staff takes a
  // personal-training session, who booked it (`0079`) and who marked it (`0312`), on the same footing;
  // `ON DELETE set null`, the session kept since a pack may have been charged for it. The
  // person booked is a record on the gym's list, not an account.
  "gym_pt_appointments",
  // gym_staff_invites.invited_by and answered_by — who sent a staff invitation and who
  // accepted, declined or cancelled it (`0059`), on gym_leads' footing: the gym's record;
  // `ON DELETE set null`. Deleted when the gym closes.
  "gym_staff_invites",
  // gym_staff_roles.created_by — who made one of the gym's own staff roles (`0059`), on
  // the same footing.
  "gym_staff_roles",
  // gym_co_owner_requests.user_id and requested_by — whom the owner asked to be a co-owner
  // and the answer (`0129`): the gym's record of who holds its keys. The person asked goes
  // with their account (`ON DELETE cascade`), the owner who asked is set null.
  "gym_co_owner_requests",
  // gym_owner_requests.user_id and requested_by — which co-owner the owner asked to take the
  // gym over, and the answer (`0139`), on the same footing. `subscriptions.trial_started_by`
  // (`0139`, set null) is on the `subscriptions` line below.
  "gym_owner_requests",
  // gym_member_notes.author_user_id — which member of staff wrote a note on a person's
  // record (`0083`), on gym_leads' footing: the gym's record; `ON DELETE set null`. The
  // note goes with the record it is about.
  "gym_member_notes",
  // gym_member_tags.created_by and gym_member_entry_tags.created_by — who made one of the
  // gym's tags and who put it on a record (`0083`), on the same footing.
  "gym_member_tags",
  "gym_member_entry_tags",
  // gym_member_payers.set_by — which member of staff named who pays for a person (`0140`;
  // 18i), on the same footing. Both people are records on the gym's list, not accounts.
  "gym_member_payers",
  // gym_group_messages.sent_by — which member of staff sent a message to a group (`0092`),
  // on the same footing: the gym's record; `ON DELETE set null`. Each person's own copy is
  // a gym_member_messages row, deleted with them. The words are free text staff typed and
  // can name a member ("Zed, your locker key is at the desk"): they stay with the gym, on a
  // staff note's footing, for a year (`GYM_SENT_MESSAGES_KEPT_DAYS`), then removed with every copy.
  "gym_group_messages",
  // gym_ready_made_messages.saved_by — which member of staff saved one of the business's own
  // ready-made messages (`0285`; 28c), on the same footing; `ON DELETE set null`. The words
  // are the business's own, kept until it removes them or goes.
  "gym_ready_made_messages",
  // gym_member_payments.recorded_by and undone_by — which member of staff recorded a
  // payment in the gym's notebook and who took it back (`0093`), on gym_leads' footing:
  // the gym's record; `ON DELETE set null`. The person who paid is a record on the gym's
  // list, not an account; a record deleted for good leaves its payments with no name (0116).
  "gym_member_payments",
  // gym_member_bills.voided_by and fee_kept_by, and gym_member_refunds.recorded_by and undone_by — which
  // member of staff cancelled a bill, kept a fee (`0181`), noted a refund or took one back (`0094`), on the
  // same footing. Neither holds a typed word: a reason is one of a fixed list.
  "gym_member_bills",
  "gym_member_refunds",
  // gym_sales.recorded_by and undone_by — which member of staff recorded a sale at the
  // desk and who took it back (`0102`), on the same footing: the gym's record; `ON DELETE
  // set null`. Who bought it is a record on the gym's list, not an account, and a sale
  // holds no typed word: the product's name as it was sold.
  "gym_sales",
  // gym_sale_refunds.recorded_by and undone_by — which member of staff noted a refund of a
  // sale and who voided it (`0128`), on gym_sales' footing. A reason is one of a fixed list.
  "gym_sale_refunds",
  // gym_payment_connections.connected_by — which owner connected the gym's Square account
  // (`0142`; 18d-i), on gym_leads' footing: the gym's record; `ON DELETE set null`. The
  // account itself is the gym's business, never the person's.
  "gym_payment_connections",
  // gym_payment_connect_starts.user_id — a press of Connect Square waiting ten minutes for
  // Square (`0142`): a one-time credential, on one_time_tokens' footing, never exported; it
  // goes with the account (`ON DELETE cascade`) and the worker forgets it once it runs out.
  "gym_payment_connect_starts",
  // gym_square_terminals.created_by — which owner paired a Square Terminal (`0147`; 18d-ii-b-i),
  // on gym_payment_connections' footing: the gym's record; `ON DELETE set null`. A Terminal is
  // the gym's device, named by Square's serial number; nothing in the row is about a person.
  "gym_square_terminals",
  // gym_member_cards.saved_by — who saved a person's card on file, a member of staff at the desk
  // or the member in the app (`0144`; 18d-ii), on gym_leads' footing: the gym's record; `ON
  // DELETE set null`. The card is a record's, not an account's, and holds no card number:
  // Square's ids, the brand, the last four and the expiry. It goes with its record.
  "gym_member_cards",
  // gym_card_agreements.screen_user_id — whose screen a person ticked the card agreement on
  // (`0144`): the gym's proof that the person agreed, on gym_waiver_desk_signatures' footing.
  // It outlives a removed card and a record deleted for good; the purge deletes it once a year
  // has passed since that deletion and three since it was agreed
  // (repo.deleteExpiredCardAgreements).
  "gym_card_agreements",
  // gym_terminal_card_saves.started_by — which member of staff pressed Save card on Terminal for a
  // person (`0148`; 18d-ii-b-ii), on gym_member_cards' footing: the gym's record; `ON DELETE set
  // null`. It holds Square's ids and the agreement's words, no card number, and is forgotten a
  // day after the save ends.
  "gym_terminal_card_saves",
  // gym_terminal_payments.started_by — which member of staff pressed Take payment on Terminal
  // (`0149`; 18d-vi-a), on gym_member_payments' footing: the gym's record; `ON DELETE set null`.
  // It holds Square's ids and the amount, no card number, and is forgotten a day after it ends
  // unless Square took money it could not record.
  "gym_terminal_payments",
  // gym_app_payments.opened_by, closed_by_staff and cleared_by — the member's account that pressed Pay or Buy in the app, the
  // member of staff who pressed Close payment page (`0217`; 18k-ii-a), and who pressed Mark as checked on a purchase that
  // gave nothing (`0221`; 18k-iii-a), on gym_member_payments' footing: the gym's record of money
  // asked for; `ON DELETE set null`. It holds Square's ids, the amount and the card's brand and last four, no card number;
  // a purchase by a member not on the list also holds their name, proved email and the phone they gave (`bought.buyer`,
  // 18k-iii-b) until it ends, and one that may have taken money then puts them on the list with those details even where
  // the account was deleted meanwhile, as the gym's record of who paid; a closed one is forgotten a day after it ends, and
  // a record deleted for good lets go of `entry_id`.
  "gym_app_payments",
  // gym_app_cancels.user_id — the member's account that pressed Cancel in the app (`0231`; 18l), and by_entry_id, their
  // record on the gym's list, on gym_app_payments' footing: the gym's record of a membership cancelled; `ON DELETE set
  // null`. It holds the way it was cancelled, its days and a reason from a fixed list, no typed word; a record deleted
  // for good lets go of `by_entry_id`, and the membership going takes the row with it.
  // Keep my membership (`0233`; 18l-ii-a) adds kept_by_user_id and kept_by_entry_id, whoever pressed Keep, on the same footing.
  "gym_app_cancels",
  // gym_desk_cancels.user_id and undone_by_user_id — which member of staff cancelled a membership at the front desk to end on a
  // later day, and who undid it (`0234`; 18l-ii-b), on gym_app_cancels' footing: the gym's record of a membership
  // cancelled; `ON DELETE set null`. It holds the ways it was cancelled, its days and the bookings it ended; the
  // membership going takes the row with it.
  "gym_desk_cancels",
  // gym_card_charges.started_by — which member of staff pressed Charge card on file (`0158`;
  // 18d-iii-i); null for the app's own charge on a bill's date. On gym_member_payments' footing: the
  // gym's record of money asked for; `ON DELETE set null`. It holds Square's ids, the card's brand
  // and last four, and the amount, no card number; a record deleted for good lets go of
  // `entry_id` and `payer_entry_id`.
  "gym_card_charges",
  // gym_square_refunds.started_by and no_refund_by — which member of staff pressed Refund to card (`0177`; 18d-iv-a) or said no refund was needed (`0181`), on
  // gym_member_payments' footing: the gym's record of money sent back; `ON DELETE set null`. It holds Square's
  // ids, the amount, a reason from a fixed list and the card's brand and last four, no card number.
  "gym_square_refunds",
  // gym_square_disputes.charges_restarted_by — which member of staff started automatic charges again after a lost chargeback (`0188`; 18d-iv-e-ii-a), on
  // the same footing: `ON DELETE set null`. It holds Square's ids, the amount, and the card's brand and last four.
  "gym_square_disputes",
  // gym_autopay_pauses.paused_by and resumed_by — which member of staff paused or resumed automatic payments on a record's card (`0191`;
  // 18d-iv-f), on gym_member_cards' footing: the gym's record; `ON DELETE set null`. It holds only the two moments. It goes with its record.
  "gym_autopay_pauses",
  // gym_waivers.saved_by — which member of staff saved a wording of the gym's waiver
  // (`0103`), on gym_leads' footing: the gym's record; `ON DELETE set null`.
  "gym_waivers",
  // gym_waiver_signatures.user_id — a person's signature of a gym's waiver: the typed
  // name, the wording and the time (`0103`); under 18 the name is their parent's or
  // guardian's, and `signer` says so (`0287`). KEPT past Day 14 on consent_log's footing:
  // it is the gym's proof that the person agreed, wanted exactly when a claim is brought
  // after they have left. It IS in the export (exportRepo.ts). Kd ruled 2026-10-13: the
  // purge deletes it six years after the account's deletion, as the consent log
  // (repo.deleteExpiredWaiverSignatures).
  "gym_waiver_signatures",
  // gym_waiver_desk_signatures.witnessed_by — which member of staff opened the screen a
  // person signed the waiver on at the desk (`0106`), on gym_waivers' footing: the gym's
  // record; `ON DELETE set null`. Who signed is a record on the gym's list, not an account:
  // the purge deletes it six years after that record is deleted for good (3e-iii).
  "gym_waiver_desk_signatures",
  // gym_agreements.saved_by — which member of staff saved a wording of the business's membership
  // agreement (`0159`; 18u-i), on gym_waivers' footing: the gym's record; `ON DELETE set null`.
  "gym_agreements",
  // gym_agreement_signatures.witnessed_by — which member of staff opened the screen a person
  // signed a membership's agreement on (`0159`), on gym_waiver_desk_signatures' footing: the
  // gym's record; `ON DELETE set null`. Who signed is a record on the gym's list, not an account:
  // the purge deletes it six years after that record is deleted for good.
  "gym_agreement_signatures",
  // gym_agreement_sign_links.sent_by — which member of staff emailed a link to sign a
  // membership's agreement (`0162`; 18u-ii-b), on gym_agreement_signatures' footing: the gym's
  // record; `ON DELETE set null`. It goes with its membership.
  "gym_agreement_sign_links",
  // gym_referral_settings.updated_by — which member of staff last set the business's
  // Refer a friend offer (`0117`), on gym_leads' footing: the gym's record; `ON DELETE set
  // null`.
  "gym_referral_settings",
  // gym_referral_member_gifts.member_user_id — the member a Refer a friend gift was given to
  // (`0121`), on gym_leads' footing: the gym's record of money taken off its own bills and
  // sales; `ON DELETE set null`. A deleted account's gift is never used: it is for the record
  // a live account holds.
  "gym_referral_member_gifts",
  // gym_referral_kept_invites.referred_by — the member who invited a friend whose lead was
  // since deleted (`0130`), on gym_leads' footing, as its `referred_by` was: the gym's record
  // of where a member came from; `ON DELETE set null`.
  "gym_referral_kept_invites",
  "api_cost_events",
  "usage_daily",
  "trace_samples",
  "gyms", // gyms.owner_user_id
  "subscriptions", // subscriptions.owner_id — polymorphic, no FK, see below; trial_started_by (4b-ii)
  // Extra photo scans bought in the app (migration 0280, ROADMAP Stage 5 21i-i): KEPT on subscriptions' footing, the
  // record of a purchase, linked to the tombstone; nothing in it names the person. It IS in the export (export.ts).
  "scan_packs",
  "exercise_definitions", // exercise_definitions.published_by
  // blocked_sign_ins (0305, 14e): written BY the purge of somebody Kd had blocked, so that the same address, Google account or
  // Apple Account starts no new account: a hash of each, with no user link, gone BLOCKED_SIGN_IN_KEEP_DAYS after the deletion
  // (`repo.deleteExpiredBlockedSignIns`).
  "blocked_sign_ins",
  // The consent log (migration 0025): KEPT past Day 14 on the audit_log
  // footing — it is the proof a disclaimer was tapped, and a row holds only the
  // link to the tombstone, a screen name, a wording version, the words shown
  // and an app build. No name, address or health fact. Kd ruled 2026-09-09:
  // keep it for as long as a claim could be brought, then remove it — the
  // purge deletes it CONSENT_PROOF_RETENTION_DAYS (six years) after the
  // account's deletion (purge.ts, repo.deleteExpiredConsentProof). It IS in
  // the export (exportRepo.ts).
  "consent_log",
] as const;

// THE METHOD'S REMAINING BLIND SPOT IS DOCUMENTS, NOT COLUMNS (T3 round 2).
// The column-level list above is now complete — an independent re-derivation
// found only `org_member_stats`, which is a VIEW over gym_members ⋈ users
// and therefore not storage. But identity can also sit INSIDE jsonb:
// `leaderboard_snapshots.entries` is handled only because §5.2 names it, and
// `gym_usage_reports.stats` (§5.1 keeps it 18 months) and `audit_log.meta`
// are the same shape. audit_log.meta probes clean today. A future writer of
// either could reintroduce a purged person's name where no column scan looks.
//
// WHAT SURVIVES IS NOT JUST FOREIGN KEYS, which should inform the ruling:
// `refresh_tokens` retains `ip` and `user_agent` (Day 0 REVOKES these rows,
// it does not delete them, and §5.1's "expiry + 30d" sweep does not exist in
// code yet) — so an IP ADDRESS outlives an erasure request indefinitely.
// `trace_samples.r2_key` points at stored keypoint objects, and the users
// tombstone keeps `password_hash` (SPEC GAP 2). These are identifiers and
// credentials, not bare row references.

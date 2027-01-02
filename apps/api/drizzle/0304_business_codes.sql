-- Businesses and their plans on Kd's admin page (ROADMAP Stage 2 item 14d; Kd, 2026-12-29,
-- rulings/2026-12-29-14-admin-control-plan.md and 2026-12-29-14d.md).
-- `second_trial_codes` now holds both kinds of free trial code Kd makes, so a code typed is looked up in one place:
--   the second free trial of one owner (0134): `person_hash`, the usual days;
--   a longer first free trial (this job): `trial_days`, for whichever business types it first.
-- Exactly one of the two is set. `code_locked` is the code itself, locked (`modules/admin/codeBox.ts`), so that Kd's page can
-- show it until it is used, when it is emptied; `code_hash` is still what a typed code is looked up by. `first_letters` and
-- `note` are how he knows a used one again. `batch_id` and `batch_number` are the press that made it, so one press sent twice
-- makes its codes once.
-- `subscriptions.trial_given_at`: when Kd last set this free trial's last day himself. He has looked at that business, so the
-- first-people check (2d) leaves it alone, as it does a trial a code started.
-- `usage_limits` (0226, emptied by 0303) is NOT dropped here: the online server has not run 0303's version yet, and the one
-- it runs reads the table at every plan check while this migration is applied. Forward-only. Hand-written; its journal entry
-- is part of this commit.
ALTER TABLE "second_trial_codes" ALTER COLUMN "person_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "trial_days" smallint;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "code_locked" text;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "first_letters" text;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD COLUMN "batch_number" smallint;--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD CONSTRAINT "second_trial_codes_kind_check" CHECK (("person_hash" IS NULL) <> ("trial_days" IS NULL));--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD CONSTRAINT "second_trial_codes_trial_days_check" CHECK ("trial_days" IS NULL OR "trial_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD CONSTRAINT "second_trial_codes_note_check" CHECK (char_length("note") <= 100);--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD CONSTRAINT "second_trial_codes_cancelled_check" CHECK ("cancelled_at" IS NULL OR "used_at" IS NULL);--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD CONSTRAINT "second_trial_codes_batch_check" CHECK (("batch_id" IS NULL) = ("batch_number" IS NULL));--> statement-breakpoint
ALTER TABLE "second_trial_codes" ADD CONSTRAINT "second_trial_codes_batch_uq" UNIQUE("batch_id","batch_number");--> statement-breakpoint
CREATE INDEX "second_trial_codes_newest_idx" ON "second_trial_codes" USING btree ("created_at" DESC,"id" DESC);--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "trial_given_at" timestamp with time zone;

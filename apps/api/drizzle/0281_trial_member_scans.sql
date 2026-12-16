-- The photo scans each member has for the whole of a business's free trial (ROADMAP Stage 3 4a-i; Kd, 2026-12-16,
-- rulings/2026-12-16-4a-i.md: "in those 15 days trial their members get 5 scan total not per day"). Hand-written, as
-- `0016` onwards are; its journal entry is part of this commit.
--
-- Kept on the trial when it starts, so a trial keeps the number it began with; null on every other row, and on a trial
-- begun before this, whose members keep the plan's number a day as they had.
ALTER TABLE "subscriptions" ADD COLUMN "trial_member_scans" smallint;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_trial_member_scans_check" CHECK (
  "trial_member_scans" IS NULL OR "trial_member_scans" > 0
);

-- Kd closes a business and opens it again, and the "have a look" warnings on his page (ROADMAP Stage 2 item 14b; Kd, 2026-12-30,
-- rulings/2026-12-30-14b.md).
-- `admin_closures`: each time Kd closed a business (`gyms.status` 'archived' while it is), with the reason its owners are told, his
--   own note, the owners the email reached, when he opened it again, the plan the closing set to end, which opening takes
--   back (null once that is settled), and since when its cancel has been on its way to Paddle. One live closing a business.
-- `trial_looks`: the free trials with a clue that they are an older business opening again, as the worker last worked them out,
--   and what Kd cleared: a warning cleared comes back only for a clue he has not seen.
-- `gyms_archived_idx`: the worker asks every minute which closed businesses still have a plan to stop.
-- `usage_limits` is still NOT dropped (0304's note): by the records the online server has not run 0303 yet. Forward-only.
-- Hand-written; its journal entry is part of this commit.
CREATE TABLE "admin_closures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "gym_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "closed_at" timestamp with time zone NOT NULL,
  "opened_at" timestamp with time zone,
  "told_at" timestamp with time zone,
  "told_user_ids" uuid[] DEFAULT '{}' NOT NULL,
  "stopped_subscription_id" uuid,
  "cancel_asked_at" timestamp with time zone,
  CONSTRAINT "admin_closures_reason_check" CHECK ("reason" IN ('fraud','second_trial','messages','illegal','terms')),
  CONSTRAINT "admin_closures_note_check" CHECK (char_length("note") <= 300),
  CONSTRAINT "admin_closures_opened_check" CHECK ("opened_at" IS NULL OR "opened_at" >= "closed_at")
);--> statement-breakpoint
ALTER TABLE "admin_closures" ADD CONSTRAINT "admin_closures_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_closures" ADD CONSTRAINT "admin_closures_stopped_subscription_id_subscriptions_id_fk" FOREIGN KEY ("stopped_subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_closures_live_uq" ON "admin_closures" USING btree ("gym_id") WHERE "opened_at" IS NULL;--> statement-breakpoint
CREATE INDEX "admin_closures_gym_idx" ON "admin_closures" USING btree ("gym_id","closed_at");--> statement-breakpoint
CREATE INDEX "admin_closures_to_settle_idx" ON "admin_closures" USING btree ("opened_at") WHERE "opened_at" IS NOT NULL AND "stopped_subscription_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "trial_looks" (
  "gym_id" uuid PRIMARY KEY NOT NULL,
  "clues" jsonb NOT NULL,
  "trial_started_at" timestamp with time zone NOT NULL,
  "found_at" timestamp with time zone NOT NULL,
  "cleared_at" timestamp with time zone,
  "cleared_clues" jsonb DEFAULT '[]'::jsonb NOT NULL
);--> statement-breakpoint
ALTER TABLE "trial_looks" ADD CONSTRAINT "trial_looks_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trial_looks_open_idx" ON "trial_looks" USING btree ("trial_started_at") WHERE "cleared_at" IS NULL;--> statement-breakpoint
CREATE INDEX "gyms_archived_idx" ON "gyms" USING btree ("id") WHERE "status" = 'archived';

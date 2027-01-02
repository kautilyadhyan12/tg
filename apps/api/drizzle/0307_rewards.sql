-- The rewards, redone (ROADMAP Stage 5 item 45a; Kd, 2026-12-30, rulings/2026-12-30-45a.md).
-- `streaks` counts weeks: `last_activity_date` becomes `last_week`, the Monday of the last week that counted or that a
--   freeze covered. Its rows, and `user_xp`'s, are worked out from the person's own history, so the old ones are emptied and
--   made again at the person's next read or save: "longest 12 days" never reads as 12 weeks. No badge is touched.
-- `user_xp.worked_out_xp`: the total as the person's own history gives it, beside the total they have, which never falls by
--   itself: a save adds what it earned, and a deletion takes what it had and nothing that was kept for them. `worked_out_zone`: the
--   time zone it was read in, so that a move to another is never taken for something earned.
-- A streak goal is in weeks: its days become weeks, rounded up.
-- `training_weeks`: the training days a week the person had planned in each week they trained, so that a number changed
--   later never makes an old week perfect, or takes one away. Null: they had answered no number yet.
-- `gym_challenge_finishes`: who reached the number, or finished in the first three, of a business's challenge, written once
--   after it ends; `gym_challenges.finishers_at` says when.
-- Forward-only. Hand-written; its journal entry is part of this commit.
ALTER TABLE "streaks" RENAME COLUMN "last_activity_date" TO "last_week";--> statement-breakpoint
DELETE FROM "streaks";--> statement-breakpoint
ALTER TABLE "streaks" ADD CONSTRAINT "streaks_last_week_check" CHECK ("last_week" IS NULL OR extract(isodow FROM "last_week") = 1);--> statement-breakpoint
DELETE FROM "user_xp";--> statement-breakpoint
ALTER TABLE "user_xp" ADD COLUMN "worked_out_xp" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_xp" ADD COLUMN "worked_out_zone" text;--> statement-breakpoint
UPDATE "user_goals" SET "target" = ceil("target" / 7.0)::int WHERE "kind" = 'streak' AND "target" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "training_weeks" (
  "user_id" uuid NOT NULL,
  "week_start" date NOT NULL,
  "planned_days" smallint,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "training_weeks_pkey" PRIMARY KEY("user_id","week_start"),
  CONSTRAINT "training_weeks_monday_check" CHECK (extract(isodow FROM "week_start") = 1),
  CONSTRAINT "training_weeks_planned_check" CHECK ("planned_days" BETWEEN 1 AND 7)
);--> statement-breakpoint
ALTER TABLE "training_weeks" ADD CONSTRAINT "training_weeks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_challenges" ADD COLUMN "finishers_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE "gym_challenge_finishes" (
  "gym_id" uuid NOT NULL,
  "challenge_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "gym_challenge_finishes_pk" PRIMARY KEY("challenge_id","user_id")
);--> statement-breakpoint
ALTER TABLE "gym_challenge_finishes" ADD CONSTRAINT "gym_challenge_finishes_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_challenge_finishes" ADD CONSTRAINT "gym_challenge_finishes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_challenge_finishes" ADD CONSTRAINT "gym_challenge_finishes_challenge_fk" FOREIGN KEY ("gym_id","challenge_id") REFERENCES "public"."gym_challenges"("gym_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gym_challenge_finishes_user_idx" ON "gym_challenge_finishes" USING btree ("user_id");

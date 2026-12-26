-- What the two extra passes over watch data asked for (ROADMAP Stage 5 40f). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
-- The start a run's phone sent, kept only where the run was moved back because that phone's clock was ahead: two runs are
-- weighed as one run by the starts sent, never by where each was moved to. And whether the person named the run themselves,
-- so KWAZO's own run that takes a watch's copy's place keeps that name.
ALTER TABLE "runs" ADD COLUMN "sent_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "renamed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- When a deleted run began and ended, and whether it counted, so another app's copy of it never comes back. Empty for a copy
-- a KWAZO run took the place of, and for a run deleted before this.
ALTER TABLE "run_removed_ids" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "run_removed_ids" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "run_removed_ids" ADD COLUMN "counted" boolean;--> statement-breakpoint
ALTER TABLE "run_removed_ids" ADD CONSTRAINT "run_removed_ids_times_check" CHECK (("started_at" IS NULL AND "ended_at" IS NULL AND "counted" IS NULL) OR ("started_at" IS NOT NULL AND "ended_at" IS NOT NULL AND "ended_at" >= "started_at" AND "counted" IS NOT NULL));--> statement-breakpoint
-- A person's deleted runs by when they were, in place of by the person alone: looked through beside each of their gym
-- workouts from an app.
CREATE INDEX "run_removed_ids_user_started_idx" ON "run_removed_ids" USING btree ("user_id","started_at");--> statement-breakpoint
DROP INDEX "run_removed_ids_user_idx";--> statement-breakpoint
-- The time and weight a scale's app saved, kept once the person has changed that weigh-in, so another app's copy of the same
-- weighing is still known.
ALTER TABLE "body_measurements" ADD COLUMN "app_measured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "body_measurements" ADD COLUMN "app_weight_kg" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_app_weighing_check" CHECK (("app_measured_at" IS NULL) = ("app_weight_kg" IS NULL) AND ("app_measured_at" IS NULL OR "source" = 'health_connect'));

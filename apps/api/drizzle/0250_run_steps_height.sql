-- The height an indoor run's steps were measured with (ROADMAP Stage 5 job 37u, the second running hunt's G1).
-- Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- A treadmill run teaches the person's step length from the treadmill's distance and the distance their steps made from
-- their height alone (`steps_m`). That distance is in straight proportion to the height it was worked out with, so it is
-- kept beside it: once the person corrects their height, the lesson is read at the height they have now. Empty on every
-- run outdoors and on every indoor run saved before this one (read as before).
ALTER TABLE "runs" ADD COLUMN "steps_height_cm" numeric;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_steps_height_check" CHECK ("runs"."steps_height_cm" IS NULL OR "runs"."steps_height_cm" > 0);

-- A run from a watch, brought in through Android's Health Connect (ROADMAP Stage 5 job 40a).
-- Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Somebody runs with only their watch; the watch's own app (Garmin Connect, Samsung Health, Fitbit, ...) puts the run
-- into Health Connect, and the phone brings it into Your runs. Kept beside the run: the app it came from, by its name as
-- the phone showed it ("Garmin Connect", for "From Garmin Connect" under the run) and by its Android package name. Both
-- or neither: every run saved before this one was recorded in KWAZO, and both stay empty for those.
--
-- Such a run's `source` is 'health_connect'. Its `kind` stays 'outdoor': `kind` says whether KWAZO's own recorder
-- counted the run from the phone's steps ('indoor', 0248), which a run from another app never is; a treadmill run from a
-- watch has no route, and its distance is the one its app wrote.
ALTER TABLE "runs" ADD COLUMN "from_app" text;
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "from_package" text;
--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_from_app_check" CHECK (("runs"."from_app" IS NULL AND "runs"."from_package" IS NULL) OR (char_length("runs"."from_app") BETWEEN 1 AND 60 AND char_length("runs"."from_package") BETWEEN 3 AND 255 AND "runs"."kind" = 'outdoor'));

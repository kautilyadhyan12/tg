-- Each scored rep's numbers of a set the camera judged (spec Part 2 §13.10.6; ROADMAP Stage 5 job 65i-b). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- One new column, empty on every old row and on every set the camera did not judge: how far each rep went, its pace, how
-- still it was, when it began and how long it took, as the form report draws them. Numbers and the movement files' own words
-- only, checked by `setQualitySchema` before they are written.
--
-- json, not jsonb: they are only ever read whole, and a set of 10 real squat reps takes 459 bytes as json and 1,176 as jsonb.
ALTER TABLE "workout_sets" ADD COLUMN "quality" json;--> statement-breakpoint
-- They go with a set the camera counted AND scored, and with no other, whoever writes the row. `counted` is empty on old rows,
-- and an empty value compared with '=' would let the row through: hence IS NOT DISTINCT FROM.
ALTER TABLE "workout_sets" ADD CONSTRAINT "workout_sets_quality_check" CHECK ("workout_sets"."quality" IS NULL OR ("workout_sets"."counted" IS NOT DISTINCT FROM 'camera' AND "workout_sets"."rep_scores" IS NOT NULL));

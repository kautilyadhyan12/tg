-- A person's own numbers for an exercise (spec Part 2 §13.5; ROADMAP Stage 5 63g). Forward-only. Hand-written,
-- as `0016` onwards are; its journal entry is part of this commit.
--
-- One row a person and exercise: the sets, reps or time, weight and rest they set on its page, kept so a new
-- phone has them. The newest change wins by `edited_at`, the phone's own time of it. Back to the Library's
-- numbers keeps the row with `measured_in` and `sets` null and its time, so an older change still on its way
-- keeps nothing. The sets are a JSON list of at most 10, each read through the shared schema; the checks bound
-- what any writer can keep. Deleted and exported with the person (privacy/tables.ts).
CREATE TABLE "own_exercise_sets" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "exercise_id" uuid NOT NULL REFERENCES "exercises"("id"),
  "measured_in" text,
  "sets" jsonb,
  "edited_at" timestamptz NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "own_exercise_sets_pkey" PRIMARY KEY ("user_id", "exercise_id"),
  CONSTRAINT "own_exercise_sets_measured_in_check" CHECK ("measured_in" IN ('reps','time')),
  CONSTRAINT "own_exercise_sets_both_or_neither_check" CHECK (("measured_in" IS NULL) = ("sets" IS NULL)),
  CONSTRAINT "own_exercise_sets_sets_check" CHECK ("sets" IS NULL OR CASE WHEN jsonb_typeof("sets") = 'array' THEN jsonb_array_length("sets") BETWEEN 1 AND 10 ELSE false END)
);

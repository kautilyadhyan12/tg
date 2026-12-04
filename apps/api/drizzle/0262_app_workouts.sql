-- Gym workouts from a watch, brought in through Google Health Connect (ROADMAP Stage 5 job 40d). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Somebody trains at the gym with their watch recording it (Strength training, HIIT, Yoga, ...); its app puts the session
-- into Health Connect and the phone sends it here. A table of its own, apart from `workouts` (the workouts recorded in
-- KWAZO set by set, which XP, records and badges read), so nothing that reads those ever counts one of these by mistake.
-- The streak, Progress's Calendar and Today read these on purpose. `kind` is Health Connect's own number, one of the gym
-- kinds; `moving_s` its time less its pauses; the heart rate's average and highest worked out on the server from the
-- readings, which are not kept; `from_app` and `from_package` the app it came from.
--
-- A deleted one never comes back: its removed id keeps its times, so the same workout from another app is known again.
CREATE TABLE "app_workouts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" smallint NOT NULL,
	"name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"moving_s" integer NOT NULL,
	"kcal" integer,
	"heart_avg" smallint,
	"heart_max" smallint,
	"time_zone" text,
	"source" text DEFAULT 'health_connect' NOT NULL,
	"from_app" text NOT NULL,
	"from_package" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_workouts_kind_check" CHECK ("app_workouts"."kind" IN (0, 9, 10, 13, 25, 26, 36, 48, 54, 69, 70, 71, 81, 83)),
	CONSTRAINT "app_workouts_name_check" CHECK (char_length("app_workouts"."name") BETWEEN 1 AND 60),
	CONSTRAINT "app_workouts_times_check" CHECK ("app_workouts"."ended_at" > "app_workouts"."started_at" AND "app_workouts"."ended_at" - "app_workouts"."started_at" <= interval '6 hours'),
	CONSTRAINT "app_workouts_moving_check" CHECK ("app_workouts"."moving_s" >= 0 AND "app_workouts"."moving_s" <= 21600),
	CONSTRAINT "app_workouts_kcal_check" CHECK ("app_workouts"."kcal" IS NULL OR "app_workouts"."kcal" >= 1),
	CONSTRAINT "app_workouts_heart_check" CHECK (("app_workouts"."heart_avg" IS NULL AND "app_workouts"."heart_max" IS NULL) OR ("app_workouts"."heart_avg" BETWEEN 30 AND 240 AND "app_workouts"."heart_max" BETWEEN 30 AND 240 AND "app_workouts"."heart_avg" <= "app_workouts"."heart_max")),
	CONSTRAINT "app_workouts_source_check" CHECK ("app_workouts"."source" IN ('health_connect')),
	CONSTRAINT "app_workouts_from_check" CHECK (char_length("app_workouts"."from_app") BETWEEN 1 AND 60 AND char_length("app_workouts"."from_package") BETWEEN 3 AND 255)
);
--> statement-breakpoint
CREATE TABLE "app_workout_removed_ids" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_workouts" ADD CONSTRAINT "app_workouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app_workout_removed_ids" ADD CONSTRAINT "app_workout_removed_ids_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "app_workouts_user_started_idx" ON "app_workouts" USING btree ("user_id","started_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "app_workout_removed_ids_user_started_idx" ON "app_workout_removed_ids" USING btree ("user_id","started_at");

-- A person's steps each day, through Google Health Connect (ROADMAP Stage 5 item 40b). Forward-only. Hand-written, as
-- `0016` onwards are; its journal entry is part of this commit.
--
-- The phone asks Health Connect for each day's total (the phone's own steps and a watch's, each step once) and sends it.
-- One row a person and day: the reading taken last on the phone wins, so a day sent twice is the same row. `source` says
-- how the steps were measured; `zone` is the phone's time zone, in which the day was counted.
CREATE TABLE "step_days" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"steps" integer NOT NULL,
	"source" text NOT NULL,
	"zone" text NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "step_days_user_id_day_pk" PRIMARY KEY ("user_id", "day"),
	CONSTRAINT "step_days_steps_check" CHECK ("steps" BETWEEN 0 AND 300000),
	CONSTRAINT "step_days_source_check" CHECK ("source" IN ('health_connect'))
);
--> statement-breakpoint
ALTER TABLE "step_days" ADD CONSTRAINT "step_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

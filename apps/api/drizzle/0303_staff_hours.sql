-- Staff hours (spec Part 3 §19; ROADMAP Stage 2 item 32a-i, 2026-12-27). `gym_staff_hours` is one row a clock-in,
-- closed by its clock-out; a row with none counts no hours, and a person has at most one such row at a business.
-- `work_day` is the day it began in the business's time zone, written once. `clock_in_key` is one press of Clock in,
-- so a press sent twice starts one entry. The rows point at the person, not at their staff row: they stay for the
-- owner when somebody leaves the staff. `gym_staff.records_hours` is the owner's switch for each person and
-- `gyms.hours_week_start` the day the business's week starts (1 Monday to 7 Sunday). Forward-only. Hand-written; its
-- journal entry is part of this commit.
CREATE TABLE "gym_staff_hours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"work_day" date NOT NULL,
	"clocked_in_at" timestamp with time zone NOT NULL,
	"clocked_out_at" timestamp with time zone,
	"added_later" boolean DEFAULT false NOT NULL,
	"clock_in_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_staff_hours_key_uq" UNIQUE("gym_id","user_id","clock_in_key"),
	CONSTRAINT "gym_staff_hours_span_check" CHECK ("clocked_out_at" IS NULL OR "clocked_out_at" >= "clocked_in_at"),
	CONSTRAINT "gym_staff_hours_later_check" CHECK (NOT "added_later" OR "clocked_out_at" IS NOT NULL),
	CONSTRAINT "gym_staff_hours_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE cascade,
	CONSTRAINT "gym_staff_hours_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id")
);--> statement-breakpoint
CREATE UNIQUE INDEX "gym_staff_hours_open_uq" ON "gym_staff_hours" ("gym_id","user_id") WHERE "clocked_out_at" IS NULL;--> statement-breakpoint
CREATE INDEX "gym_staff_hours_day_idx" ON "gym_staff_hours" ("gym_id","work_day");--> statement-breakpoint
CREATE INDEX "gym_staff_hours_person_idx" ON "gym_staff_hours" ("user_id","gym_id","work_day");--> statement-breakpoint
ALTER TABLE "gym_staff" ADD COLUMN "records_hours" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gyms" ADD COLUMN "hours_week_start" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "gyms" ADD CONSTRAINT "gyms_hours_week_start_check" CHECK ("hours_week_start" BETWEEN 1 AND 7);

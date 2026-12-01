-- The run plans a gym gives its members (spec Part 6 §16.6; ROADMAP Stage 2 24c). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- A plan is the gym's: a name, its units, and 1 to 24 weeks, Monday first, each day undecided (null), a
-- rest day or a run with its effort and the coach's note (`gymRunWeeksSchema` in `@app/shared`).
-- Who wrote it and who changed it last are the only user links, both `ON DELETE set null`, as
-- `gym_meal_plans`'. Who gets it: one row a group, as
-- `gym_meal_plan_audiences` (0213), each group one run plan, the newest given wins. `layout` counts up
-- each time a week is added or taken out, so a day saved from a screen that showed the weeks before
-- they moved is refused, never written into the week that moved into its place.
CREATE TABLE "gym_run_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"gym_id" uuid NOT NULL,
	"name" text NOT NULL,
	"units" text NOT NULL,
	"weeks" jsonb NOT NULL,
	"layout" integer DEFAULT 0 NOT NULL,
	"recent_changes" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"written_by_user_id" uuid,
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_run_plans_gym_id_uq" UNIQUE ("gym_id", "id"),
	CONSTRAINT "gym_run_plans_units_check" CHECK ("units" IN ('metric', 'imperial')),
	CONSTRAINT "gym_run_plans_weeks_check" CHECK (jsonb_typeof("weeks") = 'array' AND jsonb_array_length("weeks") BETWEEN 1 AND 24),
	CONSTRAINT "gym_run_plans_name_check" CHECK (char_length("name") BETWEEN 1 AND 60),
	CONSTRAINT "gym_run_plans_layout_check" CHECK ("layout" >= 0)
);--> statement-breakpoint
ALTER TABLE "gym_run_plans" ADD CONSTRAINT "gym_run_plans_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_run_plans" ADD CONSTRAINT "gym_run_plans_written_by_user_id_users_id_fk" FOREIGN KEY ("written_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_run_plans" ADD CONSTRAINT "gym_run_plans_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- One name for one run plan in a gym, whatever its capitals.
CREATE UNIQUE INDEX "gym_run_plans_gym_name_uq" ON "gym_run_plans" ("gym_id", lower("name"));--> statement-breakpoint
CREATE INDEX "gym_run_plans_written_by_idx" ON "gym_run_plans" ("written_by_user_id");--> statement-breakpoint
CREATE INDEX "gym_run_plans_changed_by_idx" ON "gym_run_plans" ("changed_by_user_id");--> statement-breakpoint
CREATE TABLE "gym_run_plan_audiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"membership_type_id" uuid,
	"tag_id" uuid,
	"entry_id" uuid,
	"given_by_user_id" uuid,
	"given_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_run_plan_audiences_plan_fk" FOREIGN KEY ("gym_id", "plan_id") REFERENCES "gym_run_plans" ("gym_id", "id") ON DELETE CASCADE,
	CONSTRAINT "gym_run_plan_audiences_type_fk" FOREIGN KEY ("gym_id", "membership_type_id") REFERENCES "gym_membership_types" ("gym_id", "id") ON DELETE CASCADE,
	CONSTRAINT "gym_run_plan_audiences_tag_fk" FOREIGN KEY ("gym_id", "tag_id") REFERENCES "gym_member_tags" ("gym_id", "id") ON DELETE CASCADE,
	CONSTRAINT "gym_run_plan_audiences_entry_fk" FOREIGN KEY ("gym_id", "entry_id") REFERENCES "gym_member_list_entries" ("gym_id", "id") ON DELETE CASCADE,
	CONSTRAINT "gym_run_plan_audiences_kind_check" CHECK (
		("kind" = 'everyone' AND "membership_type_id" IS NULL AND "tag_id" IS NULL AND "entry_id" IS NULL)
		OR ("kind" = 'membership_type' AND "membership_type_id" IS NOT NULL AND "tag_id" IS NULL AND "entry_id" IS NULL)
		OR ("kind" = 'tag' AND "tag_id" IS NOT NULL AND "membership_type_id" IS NULL AND "entry_id" IS NULL)
		OR ("kind" = 'member' AND "entry_id" IS NOT NULL AND "membership_type_id" IS NULL AND "tag_id" IS NULL)
	)
);--> statement-breakpoint
ALTER TABLE "gym_run_plan_audiences" ADD CONSTRAINT "gym_run_plan_audiences_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_run_plan_audiences" ADD CONSTRAINT "gym_run_plan_audiences_given_by_user_id_users_id_fk" FOREIGN KEY ("given_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gym_run_plan_audiences_plan_idx" ON "gym_run_plan_audiences" ("gym_id", "plan_id");--> statement-breakpoint
CREATE INDEX "gym_run_plan_audiences_given_by_idx" ON "gym_run_plan_audiences" ("given_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gym_run_plan_audiences_everyone_uq" ON "gym_run_plan_audiences" ("gym_id") WHERE "kind" = 'everyone';--> statement-breakpoint
CREATE UNIQUE INDEX "gym_run_plan_audiences_type_uq" ON "gym_run_plan_audiences" ("gym_id", "membership_type_id") WHERE "kind" = 'membership_type';--> statement-breakpoint
CREATE UNIQUE INDEX "gym_run_plan_audiences_tag_uq" ON "gym_run_plan_audiences" ("gym_id", "tag_id") WHERE "kind" = 'tag';--> statement-breakpoint
CREATE UNIQUE INDEX "gym_run_plan_audiences_entry_uq" ON "gym_run_plan_audiences" ("gym_id", "entry_id") WHERE "kind" = 'member';

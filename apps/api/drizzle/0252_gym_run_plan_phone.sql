-- A gym's run plan on the member's phone (spec Part 6 §16.6; ROADMAP Stage 5 37w). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- `own_run_plans.choice` may now be 'gym', naming the gym in `gym_id`, as `recommended_choices` names the
-- gym of a meal plan (0225). A gym deleted sets `gym_id` to null and leaves 'gym', which is read as no pick,
-- so the check runs one way only: a gym is named by the gym's pick alone.
--
-- `gym_run_plan_starts`: the day a gym's run plan first reached each member, one row a member and gym. Their
-- week 1 starts on the Monday after it. A different plan from the gym replaces the row; the plan deleted takes
-- it with it. The plan is named with its gym, so a row never names another gym's plan.
ALTER TABLE "own_run_plans" ADD COLUMN "gym_id" uuid;--> statement-breakpoint
ALTER TABLE "own_run_plans" ADD CONSTRAINT "own_run_plans_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_run_plans" DROP CONSTRAINT "own_run_plans_choice_check";--> statement-breakpoint
ALTER TABLE "own_run_plans" ADD CONSTRAINT "own_run_plans_choice_check" CHECK ("choice" IN ('suggested', 'mine', 'gym'));--> statement-breakpoint
ALTER TABLE "own_run_plans" ADD CONSTRAINT "own_run_plans_gym_check" CHECK ("gym_id" IS NULL OR "choice" = 'gym');--> statement-breakpoint
CREATE INDEX "own_run_plans_gym_idx" ON "own_run_plans" ("gym_id");--> statement-breakpoint
CREATE TABLE "gym_run_plan_starts" (
	"user_id" uuid NOT NULL,
	"gym_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"reached_on" date NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_run_plan_starts_user_id_gym_id_pk" PRIMARY KEY ("user_id", "gym_id")
);--> statement-breakpoint
ALTER TABLE "gym_run_plan_starts" ADD CONSTRAINT "gym_run_plan_starts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_run_plan_starts" ADD CONSTRAINT "gym_run_plan_starts_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_run_plan_starts" ADD CONSTRAINT "gym_run_plan_starts_plan_fk" FOREIGN KEY ("gym_id", "plan_id") REFERENCES "public"."gym_run_plans"("gym_id", "id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gym_run_plan_starts_plan_idx" ON "gym_run_plan_starts" ("gym_id", "plan_id");

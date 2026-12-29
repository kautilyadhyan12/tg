-- KWAZO Pro free from Kd (ROADMAP Stage 2 item 14c; Kd, 2026-12-29, rulings/2026-12-29-14-admin-control-plan.md): he ticks
-- people on the admin page and gives each KWAZO Pro for a number of days. One row for each person of a press; given again
-- while it runs, the next row starts where the last one ends. It ends by itself (every read asks the clock) and
-- `taken_back_at` ends it at once. Never a `subscriptions` row: a person has one live one there, and a gift in it would stop
-- a purchase being written. `press_id` names the press, so one sent twice gives the days once.
-- `audit_log_admin_idx` is what the admin page's "What you did" reads. Forward-only. Hand-written; its journal entry is part
-- of this commit.
CREATE TABLE "pro_gifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"press_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"days" smallint NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"taken_back_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pro_gifts_user_press_uq" UNIQUE("user_id","press_id"),
	CONSTRAINT "pro_gifts_days_check" CHECK ("days" BETWEEN 1 AND 365),
	CONSTRAINT "pro_gifts_ends_check" CHECK ("ends_at" > "starts_at"),
	CONSTRAINT "pro_gifts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX "pro_gifts_user_ends_idx" ON "pro_gifts" USING btree ("user_id","ends_at") WHERE "taken_back_at" IS NULL;--> statement-breakpoint
CREATE INDEX "audit_log_admin_idx" ON "audit_log" USING btree ("actor_user_id","id" DESC) WHERE "action" LIKE 'admin.%' OR "action" IN ('org.page_taken_down', 'org.page_put_back');

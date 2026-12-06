-- One email for a run of changes (Kd, 2026-12-06; rulings/2026-12-06-sign-in-passes.md). Hand-written, as `0016`
-- onwards are; its journal entry is part of this commit.
--
-- A change one person makes at a business within 10 minutes of an earlier one of theirs there is held: it is not
-- emailed on its own. When the first held one's time comes, every held one of that person's there is gathered under
-- it (`summary_of`, the gathering alert's own id on itself too) and every owner is emailed once, listing them. A Square
-- change is never held.
ALTER TABLE "owner_alerts" ADD COLUMN "held" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD COLUMN "summary_of" uuid;
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_summary_of_owner_alerts_id_fk" FOREIGN KEY ("summary_of") REFERENCES "public"."owner_alerts"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_summary_check" CHECK ("summary_of" IS NULL OR "held");
--> statement-breakpoint
CREATE INDEX "owner_alerts_actor_recent_idx" ON "owner_alerts" ("gym_id", "actor_user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "owner_alerts_summary_idx" ON "owner_alerts" ("summary_of") WHERE "summary_of" IS NOT NULL;

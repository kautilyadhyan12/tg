-- A person has KWAZO Pro one way only, bought in the app through Google Play or the App Store: KWAZO gives nobody KWAZO Pro,
-- more scans or more features (ROADMAP Stage 2 item 14c; Kd, 2026-12-29, rulings/2026-12-29-14c.md). So:
-- Kd's own numbers of scans and route plans a day (0226) are deleted, and everybody has what their plan gives. The table
-- itself stays, empty and read by nothing, because migrations run while the server's last version is still up, and that one
-- reads it at every plan check: the next migration (14d's) drops it.
-- A plan given in RevenueCat's dashboard (store 'promotional', 0279) ends here, if there is one, and the store of a plan is
-- one of the two that sell it.
-- `audit_log_admin_idx` is what the admin page's "What you did" reads. Forward-only. Hand-written; its journal entry is part
-- of this commit.
DELETE FROM "usage_limits";--> statement-breakpoint
UPDATE "subscriptions" SET
	"ended_at" = CASE WHEN "status" IN ('trialing', 'active', 'past_due') THEN COALESCE("ended_at", now()) ELSE "ended_at" END,
	"status" = CASE WHEN "status" IN ('trialing', 'active', 'past_due') THEN 'expired' ELSE "status" END,
	"store" = NULL
WHERE "store" = 'promotional';--> statement-breakpoint
ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_store_check";--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_store_check" CHECK ("store" IS NULL OR ("provider" = 'revenuecat' AND "store" IN ('play_store','app_store')));--> statement-breakpoint
CREATE INDEX "audit_log_admin_idx" ON "audit_log" USING btree ("actor_user_id","id" DESC) WHERE "action" LIKE 'admin.%' OR "action" IN ('org.page_taken_down', 'org.page_put_back');

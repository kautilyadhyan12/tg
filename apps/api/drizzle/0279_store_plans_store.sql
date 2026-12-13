-- Which store sold a plan bought in the app (ROADMAP Stage 5 21e-ii; Kd, 2026-12-13, rulings/2026-12-13-21e-ii.md).
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Settings says where a person's KWAZO Pro is managed (Google Play, the App Store) and whether it renews, and Kd's own gift
-- from RevenueCat's dashboard ('promotional') is managed nowhere and does not renew. Only these three stores give the plan:
-- RevenueCat's Test Store, which any copy of the app holding its key buys from for nothing, never does. Null on every
-- other row, and on a store plan written before this (none on the live server: RevenueCat is not set up there yet).
ALTER TABLE "subscriptions" ADD COLUMN "store" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_store_check" CHECK (
  "store" IS NULL OR ("provider" = 'revenuecat' AND "store" IN ('play_store','app_store','promotional'))
);

-- What the two extra passes over Kd's admin page found (ROADMAP Stage 2 item 14f, rulings/2026-12-30-14f.md).
-- `subscriptions.sandbox` (0303) began as false on every row, and was written only when a plan is first made, so a business's plan paid
-- in the test mode of Paddle or Razorpay read as paying, and once over as "paid before", which no free trial can follow. No live
-- account of either had been switched on by the day this was written (RUNBOOK/cutover.md), so every such plan made up to then was a
-- test; from now on each message from the company writes it. Forward-only. Hand-written; its journal entry is part of this commit.
UPDATE "subscriptions" SET "sandbox" = true
WHERE "owner_type" = 'gym' AND "provider" IN ('paddle', 'razorpay') AND "sandbox" = false AND "created_at" < '2026-12-31T00:00:00Z';

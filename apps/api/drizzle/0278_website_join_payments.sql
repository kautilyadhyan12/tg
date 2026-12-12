-- Pay online when joining, from a business's website (ROADMAP Stage 2 item 29, Q7; spec Part 3 §16.11; Kd, 2026-12-08,
-- rulings/2026-12-08-q-join-page-and-card.md). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- The visitor proves their email with a code before anybody pays (the sign-in code's own rules, its own purpose, so asking
-- to join never spends a sign-in).
ALTER TABLE "sign_in_codes" DROP CONSTRAINT "sign_in_codes_purpose_check";--> statement-breakpoint
ALTER TABLE "sign_in_codes" ADD CONSTRAINT "sign_in_codes_purpose_check"
  CHECK ("purpose" IN ('sign_in','delete_account','delete_account_web','change_email','confirm','website_join'));--> statement-breakpoint
--
-- A payment page opened from the business's website (`website`), not by a member in the app (`app`). Nobody's account
-- opened it: who is buying is the page's own `bought.buyer` (name, proved email, phone) until it ends. A membership line
-- only, on Square's page, never a card on file. `invited`: once paid, whether the invitation to the app was queued for
-- the proved address.
ALTER TABLE "gym_app_payments" ADD COLUMN "via" text DEFAULT 'app' NOT NULL;--> statement-breakpoint
ALTER TABLE "gym_app_payments" ADD COLUMN "invited" boolean;--> statement-breakpoint
ALTER TABLE "gym_app_payments" ADD CONSTRAINT "gym_app_payments_via_check" CHECK (
  "via" IN ('app','website')
  AND ("via" = 'app' OR ("opened_by" IS NULL AND "membership_type_id" IS NOT NULL AND "card_id" IS NULL))
  AND ("invited" IS NULL OR ("via" = 'website' AND "outcome" = 'paid'))
);--> statement-breakpoint
--
-- What a payment from the website reads as on a bill: paid online on Square's page, or with Cash App there (Q7).
ALTER TABLE "gym_member_payments" DROP CONSTRAINT "gym_member_payments_method_check";--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD CONSTRAINT "gym_member_payments_method_check"
  CHECK ("method" IN ('cash','upi','card_at_desk','bank_transfer','link','company','terminal','app','online','cash_app'));--> statement-breakpoint
ALTER TABLE "gym_member_payments" DROP CONSTRAINT "gym_member_payments_provider_check";--> statement-breakpoint
ALTER TABLE "gym_member_payments" ADD CONSTRAINT "gym_member_payments_provider_check" CHECK (("method" IN ('company','terminal','app','online','cash_app')) = ("provider" IS NOT NULL) AND ("provider" IS NULL) = ("provider_payment_id" IS NULL) AND ("provider" IS NULL OR (char_length("provider") BETWEEN 1 AND 40 AND char_length("provider_payment_id") BETWEEN 1 AND 200)));--> statement-breakpoint
ALTER TABLE "gym_member_refunds" DROP CONSTRAINT "gym_member_refunds_method_check";--> statement-breakpoint
ALTER TABLE "gym_member_refunds" ADD CONSTRAINT "gym_member_refunds_method_check"
  CHECK ("method" IN ('cash','upi','card_at_desk','bank_transfer','company','terminal','app','online','cash_app'));--> statement-breakpoint
--
-- A person who joined from the business's website: "Joined from your page" on their record.
ALTER TABLE "gym_member_list_entries" DROP CONSTRAINT "gym_member_list_entries_source_check";--> statement-breakpoint
ALTER TABLE "gym_member_list_entries" ADD CONSTRAINT "gym_member_list_entries_source_check" CHECK ("source" IN ('upload','typed','member','website'));--> statement-breakpoint
--
-- The invitation of somebody who has just paid on the business's website, to the address a code proved (Kd, 2026-12-12, at
-- Q7's click-through): sent first, past the day's limits and a new business's first-batch wait, which are there for an
-- imported list's addresses, so nobody who paid waits behind them. Only the website's welcome sets it.
ALTER TABLE "gym_invite_sends" ADD COLUMN "proved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "gym_invite_sends_proved_idx" ON "gym_invite_sends" USING btree ("not_before","created_at","id") WHERE "proved" AND "state" IN ('queued','sending');

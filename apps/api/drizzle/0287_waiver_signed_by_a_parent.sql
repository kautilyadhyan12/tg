-- Who signed a business's waiver in the app: the member, or their parent or guardian (ROADMAP Stage 5 item 14e-ii-b;
-- `rulings/2026-12-17-14e-ii.md`). Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this
-- commit.
--
-- Under 18, a parent or guardian signs the waiver on the phone, at Join or on the Gym tab, typing their own name; an
-- app signature is still the account's. Every signature written before this was the member's own: under 18 the app
-- kept none (14e-i, 14e-ii), so 'person' is true of every row already there. A constant default adds the column with
-- no rewrite of the table.
ALTER TABLE "gym_waiver_signatures" ADD COLUMN "signer" text DEFAULT 'person' NOT NULL;--> statement-breakpoint
ALTER TABLE "gym_waiver_signatures" ADD CONSTRAINT "gym_waiver_signatures_signer_check" CHECK ("signer" IN ('person', 'guardian'));

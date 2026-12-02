-- A fee staff took off while it was being paid (ROADMAP item 27, M4 of the money bugs). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
-- Written as 0253; renumbered 0254 when the exercise folder's 0253 merged first (63g), and stamped after it.
--
-- Marking a no-show Came, or a class or session not running, takes its unpaid fee off. While that fee is being paid on
-- the Square Terminal or from the card on file it is not taken off: Square may take the money. `remove_wanted_at` marks
-- it instead, and once Square says nothing was taken the fee comes off, if it is still not owed then. Only a fee is
-- marked. No row holds it before this, so nothing is back-filled.
ALTER TABLE "gym_member_bills" ADD COLUMN "remove_wanted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gym_member_bills" ADD CONSTRAINT "gym_member_bills_remove_wanted_check" CHECK ("remove_wanted_at" IS NULL OR "fee" IS NOT NULL);

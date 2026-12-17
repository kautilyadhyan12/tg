-- Which press of Create on the new-business form a business last took (ROADMAP Stage 3 4c; the data-integrity pass, L3).
-- Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- A press whose answer was lost is pressed again with what the owner then typed (4d). Two such presses may arrive out of
-- order, so each says which it is and only a later one changes the business. Every business made before this has taken one.
ALTER TABLE "gyms" ADD COLUMN "create_press" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "gyms" ADD CONSTRAINT "gyms_create_press_check" CHECK ("create_press" >= 1);

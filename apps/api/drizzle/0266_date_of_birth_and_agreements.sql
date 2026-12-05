-- The app for 16 and over, and "I agree" at the start (ROADMAP Stage 5 14e-i; Kd, 2026-12-05,
-- rulings/2026-12-05-14e-plan.md and rulings/2026-12-05-14e-i.md). Hand-written, as `0016` onwards
-- are; its journal entry is part of this commit. Written as 0265 and renumbered 0266 when the owner alerts job
-- merged its own 0265 first (CLAUDE.md §8).
--
-- A person gives a date of birth once, on Before you start, in place of the age typed as a number in
-- setup: a number never grows, so a person of 17 would keep the under-18 limits for good. The server
-- works the age out on the person's own day. Nobody is given one here: everybody already in the app
-- is asked once on the same screen.
ALTER TABLE "users" ADD COLUMN "date_of_birth" date;
--> statement-breakpoint
-- A date of birth is a real day from 1900 on. "Not after today" is the server's check, on the
-- person's own day.
ALTER TABLE "users" ADD CONSTRAINT "users_date_of_birth_check"
  CHECK ("date_of_birth" IS NULL OR "date_of_birth" >= DATE '1900-01-01');
--> statement-breakpoint
-- The typed age goes with everything typed in it: the age is the date of birth's from now on.
ALTER TABLE "user_fitness_profiles" DROP COLUMN "age";
--> statement-breakpoint
-- Before you start keeps an agreement to the Terms of Use and to the Privacy Policy, each with its
-- version (the documents' date), and a parent's agreement for somebody under 18, beside the
-- fitness notice's tick. Only Before you start's one request writes the three new purposes.
ALTER TABLE "consent_log" DROP CONSTRAINT "consent_log_purpose_check";
--> statement-breakpoint
ALTER TABLE "consent_log" ADD CONSTRAINT "consent_log_purpose_check"
  CHECK ("purpose" IN ('sign_up','health_step','plan_screen','terms','privacy','parent'));

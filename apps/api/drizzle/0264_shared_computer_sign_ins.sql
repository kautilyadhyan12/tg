-- Shared computer (Kd, 2026-12-04; rulings/2026-12-05-shared-computer.md). Hand-written, as `0016` onwards are; its
-- journal entry is part of this commit.
--
-- A browser sign-in made with "Shared computer" ticked ends once nobody has used it for 30 minutes, and the server
-- refuses it by itself, so the lock holds when the page was closed or the computer asleep. Each sign-in row says
-- whether it was made so and, if it was, when it was last used; the row a refresh puts in its place carries both on.
-- Every sign-in already open is not a shared one. A column with a constant default rewrites nothing.
ALTER TABLE "refresh_tokens" ADD COLUMN "shared_computer" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD COLUMN "last_used_at" timestamp with time zone;
--> statement-breakpoint
-- Only a browser's sign-in is ever a shared one, and a shared one always says when it was last used. NOT VALID, then
-- validated on its own, so the check of the rows already there does not hold up sign-ins while it reads them.
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_shared_check"
  CHECK (NOT "shared_computer" OR ("client" = 'web' AND "last_used_at" IS NOT NULL)) NOT VALID;
--> statement-breakpoint
ALTER TABLE "refresh_tokens" VALIDATE CONSTRAINT "refresh_tokens_shared_check";

-- What the two extra passes over sign-in and notifications on iPhone asked for (ROADMAP Stage 5 41k-iii). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
-- An address its service did not take a notification for waits before it is asked again (1, 2, 4 ... minutes), so one that
-- keeps failing is not sent the same notification every minute.
ALTER TABLE "push_tokens" ADD COLUMN "failed_tries" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "try_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_failed_tries_check" CHECK ("failed_tries" >= 0);--> statement-breakpoint
-- When the sign-in whose token an Apple link keeps was made: a token that arrives late never replaces a newer sign-in's.
ALTER TABLE "auth_identities" ADD COLUMN "token_at" timestamp with time zone;

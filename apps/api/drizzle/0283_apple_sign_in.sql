-- Sign in with Apple (ROADMAP Stage 5 41k-i; spec Part 6 §16.1). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
-- An Apple link keeps Apple's refresh token for it, locked under the server's key, so that deleting the account tells
-- Apple to forget KWAZO (Apple's rule for apps that offer Sign in with Apple). Only Apple's links ever hold one.
ALTER TABLE "auth_identities" ADD COLUMN "sealed_refresh_token" text;--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_sealed_token_check" CHECK ("provider" = 'apple' OR "sealed_refresh_token" IS NULL);--> statement-breakpoint
-- The tokens Apple is still to be told to forget, written in the step that lets a link go and sent by the worker until
-- Apple answers. No account and no person: only the locked token.
CREATE TABLE "sign_in_revokes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"sealed_token" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"not_before" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sign_in_revokes_provider_check" CHECK ("provider" IN ('apple')),
	CONSTRAINT "sign_in_revokes_tries_check" CHECK ("tries" >= 0)
);--> statement-breakpoint
CREATE INDEX "sign_in_revokes_due_idx" ON "sign_in_revokes" USING btree ("not_before");--> statement-breakpoint
-- A new sign-in alert names Apple as how the account was signed in.
ALTER TABLE "sign_in_alerts" DROP CONSTRAINT "sign_in_alerts_method_check";--> statement-breakpoint
ALTER TABLE "sign_in_alerts" ADD CONSTRAINT "sign_in_alerts_method_check" CHECK ("method" IN ('code', 'google', 'apple'));

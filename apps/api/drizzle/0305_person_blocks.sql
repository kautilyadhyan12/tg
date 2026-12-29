-- Kd blocks a person (ROADMAP Stage 2 item 14e; Kd, 2026-12-29, rulings/2026-12-29-14e.md).
-- `users.blocked_at`: set while the person is blocked. Every way of signing in, every session and every list of members other
--   members see reads it. The account stays 'active': their gym still has them as its customer, and nothing is deleted.
-- `person_blocks`: each block, with the reason the person is told, Kd's own note, when it ended, and when the email with the
--   reason went (null: it did not, and can be sent again). One live block a person.
-- `blocked_sign_ins`: what a blocked person's account lets go of, when its deletion is purged or a change of address is undone,
--   so that the same email address, Google account or Apple Account starts no new one for a year. Hashes only, no name.
-- `refresh_tokens.revoked_reason` learns 'blocked', so a phone or browser whose session a block ended is told why.
-- `usage_limits` is still NOT dropped (0304's note): the online server has not run 0303's version yet. Forward-only.
-- Hand-written; its journal entry is part of this commit.
ALTER TABLE "users" ADD COLUMN "blocked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "users_blocked_idx" ON "users" USING btree ("trial_person_key") WHERE "blocked_at" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "person_blocks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "reason" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "blocked_at" timestamp with time zone NOT NULL,
  "ended_at" timestamp with time zone,
  "told_at" timestamp with time zone,
  CONSTRAINT "person_blocks_reason_check" CHECK ("reason" IN ('abuse','nudity','spam','illegal','terms')),
  CONSTRAINT "person_blocks_note_check" CHECK (char_length("note") <= 300),
  CONSTRAINT "person_blocks_ended_check" CHECK ("ended_at" IS NULL OR "ended_at" >= "blocked_at")
);--> statement-breakpoint
ALTER TABLE "person_blocks" ADD CONSTRAINT "person_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "person_blocks_live_uq" ON "person_blocks" USING btree ("user_id") WHERE "ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "person_blocks_user_idx" ON "person_blocks" USING btree ("user_id","blocked_at");--> statement-breakpoint
CREATE TABLE "blocked_sign_ins" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "block_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "key_hash" text NOT NULL,
  "reason" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "blocked_sign_ins_kind_check" CHECK ("kind" IN ('email','google','apple')),
  CONSTRAINT "blocked_sign_ins_reason_check" CHECK ("reason" IN ('abuse','nudity','spam','illegal','terms')),
  CONSTRAINT "blocked_sign_ins_key_uq" UNIQUE("kind","key_hash")
);--> statement-breakpoint
CREATE INDEX "blocked_sign_ins_block_idx" ON "blocked_sign_ins" USING btree ("block_id");--> statement-breakpoint
CREATE INDEX "blocked_sign_ins_expires_idx" ON "blocked_sign_ins" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "refresh_tokens" DROP CONSTRAINT "refresh_tokens_revoked_reason_check";--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_revoked_reason_check" CHECK ("revoked_reason" IS NULL OR ("revoked_at" IS NOT NULL AND "revoked_reason" IN ('signed_in_elsewhere','blocked')));

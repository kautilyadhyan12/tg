-- The old password sign-in, closed (Kd, 2026-12-04; rulings/2026-12-04-old-password-sign-in.md). Forward-only, and
-- it cannot be undone. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- The real server no longer has the password doors (sign up, sign in, forgot, reset and change password, the old
-- verification link): businesses and members sign in with a code emailed to them, or with Google. So no account keeps
-- a password. Every account still opens with a code sent to its own address, into the same account. Deleted accounts in
-- their undo days lose theirs too. Kd's admin page keeps its own password, in `admin_passwords`, not touched here.
UPDATE "users" SET "password_hash" = NULL, "hash_algo" = NULL WHERE "password_hash" IS NOT NULL OR "hash_algo" IS NOT NULL;
--> statement-breakpoint
-- And a sign-in still open on an address never proved ends: a code, Google and the verification link all prove the
-- address, so only a password began it, perhaps by somebody who signed up under an address they do not hold (spec Part 3
-- §10, "pre-account hijacking"). The address's owner signs in with a code, as the address's first proof always ended it.
UPDATE "refresh_tokens" SET "revoked_at" = now()
WHERE "revoked_at" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "one_time_tokens"
    WHERE "one_time_tokens"."user_id" = "refresh_tokens"."user_id"
      AND "one_time_tokens"."purpose" = 'verify_email' AND "one_time_tokens"."used_at" IS NOT NULL);

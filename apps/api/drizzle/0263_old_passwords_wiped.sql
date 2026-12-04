-- The old password sign-in, closed (Kd, 2026-12-04; rulings/2026-12-04-old-password-sign-in.md). Forward-only, and
-- it cannot be undone. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- The real server no longer has the password doors (sign up, sign in, forgot, reset and change password, the old
-- verification link): businesses and members sign in with a code emailed to them, or with Google. So no account keeps
-- a password. Every account still opens with a code sent to its own address, into the same account. Deleted accounts in
-- their undo days lose theirs too. Kd's admin page keeps its own password, in `admin_passwords`, not touched here.
UPDATE "users" SET "password_hash" = NULL, "hash_algo" = NULL WHERE "password_hash" IS NOT NULL OR "hash_algo" IS NOT NULL;

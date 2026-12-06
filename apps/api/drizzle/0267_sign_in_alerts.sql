-- An email when an account signs in on a new browser or phone (Kd, 2026-12-06; rulings/2026-12-06-new-sign-in-alert.md).
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- The browsers each account has used: the SHA-256 of the random key the browser keeps in a cookie of its own (never
-- the key). A sign-in on a browser not here, by an account that has used another, is emailed. Forgotten 400 days
-- after it was last used; No on the email's page forgets the one it was about.
CREATE TABLE "known_browsers" (
  "user_id" uuid NOT NULL,
  "key_hash" text NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "known_browsers_user_id_key_hash_pk" PRIMARY KEY ("user_id", "key_hash"),
  CONSTRAINT "known_browsers_key_hash_check" CHECK ("key_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "known_browsers" ADD CONSTRAINT "known_browsers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "known_browsers_last_seen_idx" ON "known_browsers" ("last_seen_at");
--> statement-breakpoint
-- One alert for each such sign-in, written in the same step as the sign-in, so a sign-in is never made without it.
-- `sent_to` is the address the account had then: the email goes there, never to one changed since.
-- `tries` and `next_try_at` are the email's sending, the request's first and the worker's after; `sent_at` is when the
-- email service took it. The link works until `link_until`; `stopped_at` is when No was pressed. Deleted after 30 days.
CREATE TABLE "sign_in_alerts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "key_hash" text NOT NULL,
  "client" text NOT NULL,
  "method" text NOT NULL,
  "device" text,
  "sent_to" citext,
  "token_hash" text NOT NULL,
  "tries" smallint DEFAULT 0 NOT NULL,
  "next_try_at" timestamp with time zone,
  "sent_at" timestamp with time zone,
  "link_until" timestamp with time zone NOT NULL,
  "stopped_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sign_in_alerts_token_hash_unique" UNIQUE ("token_hash"),
  CONSTRAINT "sign_in_alerts_client_check" CHECK ("client" IN ('web','phone')),
  CONSTRAINT "sign_in_alerts_method_check" CHECK ("method" IN ('code','google')),
  CONSTRAINT "sign_in_alerts_device_check" CHECK ("device" IS NULL OR length("device") <= 80),
  CONSTRAINT "sign_in_alerts_tries_check" CHECK ("tries" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sign_in_alerts" ADD CONSTRAINT "sign_in_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "sign_in_alerts_next_try_idx" ON "sign_in_alerts" ("next_try_at") WHERE "next_try_at" IS NOT NULL;
--> statement-breakpoint
-- The day's alerts of one account (the cap), and the page's own reads.
CREATE INDEX "sign_in_alerts_user_idx" ON "sign_in_alerts" ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "sign_in_alerts_created_idx" ON "sign_in_alerts" ("created_at");

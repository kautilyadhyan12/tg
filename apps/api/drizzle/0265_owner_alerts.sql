-- Owners told of risky changes, and a fresh code before the Square account changes (Kd, 2026-12-04;
-- rulings/2026-12-05-owner-alerts.md). Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- A code emailed to a signed-in person to confirm it's them (`confirm`) is the account's, as change email's and delete
-- account's are. The sign-in that typed it is kept with it once it is used: only THAT sign-in counts as fresh.
ALTER TABLE "sign_in_codes" DROP CONSTRAINT "sign_in_codes_purpose_check";
--> statement-breakpoint
ALTER TABLE "sign_in_codes" ADD CONSTRAINT "sign_in_codes_purpose_check"
  CHECK ("purpose" IN ('sign_in','delete_account','delete_account_web','change_email','confirm'));
--> statement-breakpoint
ALTER TABLE "sign_in_codes" DROP CONSTRAINT "sign_in_codes_user_check";
--> statement-breakpoint
ALTER TABLE "sign_in_codes" ADD CONSTRAINT "sign_in_codes_user_check"
  CHECK (("purpose" IN ('change_email','delete_account','confirm')) = ("user_id" IS NOT NULL));
--> statement-breakpoint
ALTER TABLE "sign_in_codes" ADD COLUMN "family_id" uuid;
--> statement-breakpoint
ALTER TABLE "sign_in_codes" ADD CONSTRAINT "sign_in_codes_family_check"
  CHECK ("family_id" IS NULL OR ("purpose" = 'confirm' AND "used_at" IS NOT NULL));
--> statement-breakpoint
-- Is this sign-in fresh: read on every Square change, a few rows a person.
CREATE INDEX "sign_in_codes_confirmed_idx" ON "sign_in_codes" ("user_id", "used_at") WHERE "family_id" IS NOT NULL;
--> statement-breakpoint
-- One alert for each note the server keeps (`audit_log`) of a change the owners are told of, written in the same step
-- as the note, so a change is never made without its alert. `browser` is named by the request that made the change;
-- `tries` and `next_try_at` are the emails' sending, the request's first and the worker's after. The link works until
-- `link_until`; `stopped_at` is when an owner pressed it, signing the person out everywhere. Deleted after 30 days.
CREATE TABLE "owner_alerts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "audit_id" bigint NOT NULL,
  "gym_id" uuid NOT NULL,
  "actor_user_id" uuid NOT NULL,
  "browser" text,
  "tries" smallint DEFAULT 0 NOT NULL,
  "next_try_at" timestamp with time zone,
  "link_until" timestamp with time zone NOT NULL,
  "stopped_at" timestamp with time zone,
  "stopped_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "owner_alerts_audit_id_unique" UNIQUE ("audit_id"),
  CONSTRAINT "owner_alerts_tries_check" CHECK ("tries" >= 0),
  CONSTRAINT "owner_alerts_stopped_check" CHECK ("stopped_by" IS NULL OR "stopped_at" IS NOT NULL),
  CONSTRAINT "owner_alerts_browser_check" CHECK ("browser" IS NULL OR length("browser") <= 80)
);
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_audit_id_audit_log_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audit_log"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_stopped_by_users_id_fk" FOREIGN KEY ("stopped_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "owner_alerts_next_try_idx" ON "owner_alerts" ("next_try_at") WHERE "next_try_at" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "owner_alerts_unsent_actor_idx" ON "owner_alerts" ("actor_user_id") WHERE "tries" = 0;
--> statement-breakpoint
CREATE INDEX "owner_alerts_gym_idx" ON "owner_alerts" ("gym_id");
--> statement-breakpoint
CREATE INDEX "owner_alerts_created_idx" ON "owner_alerts" ("created_at");
--> statement-breakpoint
-- Each owner an alert went to, with the SHA-256 of their own link (the link is worked out again from the alert, the
-- owner and the server's secret, never stored). `sent_at` null: not sent yet.
CREATE TABLE "owner_alert_emails" (
  "alert_id" uuid NOT NULL,
  "owner_user_id" uuid NOT NULL,
  "token_hash" text NOT NULL,
  "sent_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "owner_alert_emails_alert_id_owner_user_id_pk" PRIMARY KEY ("alert_id", "owner_user_id"),
  CONSTRAINT "owner_alert_emails_token_hash_unique" UNIQUE ("token_hash")
);
--> statement-breakpoint
ALTER TABLE "owner_alert_emails" ADD CONSTRAINT "owner_alert_emails_alert_id_owner_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."owner_alerts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_alert_emails" ADD CONSTRAINT "owner_alert_emails_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "owner_alert_emails_owner_idx" ON "owner_alert_emails" ("owner_user_id");

-- Extra photo scans: 100 for ₹49, paid once through the store (ROADMAP Stage 5 21i-i; Kd, 2026-12-09,
-- rulings/2026-12-09-business-prices-plan.md, and 2026-12-15, rulings/2026-12-15-21i-i.md).
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- A ledger, never a bare number. `scan_packs`: one row for each pack bought, once by RevenueCat's own id for the
-- purchase, with the RevenueCat record it was read from (one record is one person's). A refund takes back what the
-- pack has unused (`taken_back`), never more. Kept after an account is deleted for good, as a plan bought in the app
-- is: the record of a purchase. `scan_pack_uses`: one row for each extra scan used, beside the scan's own
-- `metered_uses` row, which takes it with it when a failed scan is given back; deleted with the account.
CREATE TABLE "scan_packs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "provider" text NOT NULL,
  "purchase_ref" text NOT NULL,
  "record_id" text NOT NULL,
  "product_id" text NOT NULL,
  "store" text NOT NULL,
  "sandbox" boolean NOT NULL,
  "scans" integer NOT NULL,
  "taken_back" integer DEFAULT 0 NOT NULL,
  "bought_at" timestamp with time zone NOT NULL,
  "answered_at" timestamp with time zone NOT NULL,
  "refunded_at" timestamp with time zone,
  "refund_answered_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "scan_packs_purchase_uq" UNIQUE ("provider", "purchase_ref"),
  CONSTRAINT "scan_packs_provider_check" CHECK ("provider" = 'revenuecat'),
  CONSTRAINT "scan_packs_store_check" CHECK ("store" IN ('play_store','app_store')),
  CONSTRAINT "scan_packs_scans_check" CHECK ("scans" > 0),
  CONSTRAINT "scan_packs_taken_back_check" CHECK ("taken_back" BETWEEN 0 AND "scans"),
  CONSTRAINT "scan_packs_refund_check" CHECK (
    ("refunded_at" IS NULL AND "refund_answered_at" IS NULL AND "taken_back" = 0)
    OR ("refunded_at" IS NOT NULL AND "refund_answered_at" IS NOT NULL)
  )
);
--> statement-breakpoint
ALTER TABLE "scan_packs" ADD CONSTRAINT "scan_packs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "scan_packs_user_idx" ON "scan_packs" ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "scan_packs_record_idx" ON "scan_packs" ("record_id");
--> statement-breakpoint
CREATE TABLE "scan_pack_uses" (
  "metered_use_id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scan_pack_uses" ADD CONSTRAINT "scan_pack_uses_metered_use_id_metered_uses_id_fk" FOREIGN KEY ("metered_use_id") REFERENCES "public"."metered_uses"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scan_pack_uses" ADD CONSTRAINT "scan_pack_uses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "scan_pack_uses_user_idx" ON "scan_pack_uses" ("user_id");

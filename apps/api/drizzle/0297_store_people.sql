-- A person as RevenueCat knows them, and the window each use was counted in (ROADMAP Stage 5 item 21e-v, the two extra passes
-- over paying in the app, 2026-12-25). `store_people`: a random id made for RevenueCat alone, in place of the KWAZO id other
-- members see, and when RevenueCat last answered about the person. Forward-only. Hand-written, as `0016` onwards are; its
-- journal entry is part of this commit.
CREATE TABLE "store_people" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"store_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_people_store_id_uq" UNIQUE("store_id"),
	CONSTRAINT "store_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade
);--> statement-breakpoint
-- Whoever already holds something read from RevenueCat was named there by their KWAZO id, and is asked about by it still.
-- The live server holds none: nothing has been sold.
INSERT INTO "store_people" ("user_id", "store_id")
SELECT u.id, u.id FROM "users" u
WHERE EXISTS (SELECT 1 FROM "subscriptions" s WHERE s.owner_type = 'user' AND s.owner_id = u.id AND s.provider = 'revenuecat')
   OR EXISTS (SELECT 1 FROM "scan_packs" p WHERE p.user_id = u.id);--> statement-breakpoint
ALTER TABLE "metered_uses" ADD COLUMN "counted_in" text;

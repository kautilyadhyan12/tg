-- Memberships on a business's own page, Join and a free trial (ROADMAP Stage 2 item 29, Q1; spec Part 3 §16.11).
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- A membership or pack the business ticks "Show on your page" is listed there with Join (a trial with its own button).
-- A sent Join keeps what was asked for on the message (`ask`, `ask_name`) and on its lead (`wants…`), for the Leads tag,
-- Needs attention and Add as member. Nobody is made a member by it: staff add them.
ALTER TABLE "gym_membership_types" ADD COLUMN "shown_on_page" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "gym_lead_enquiries" ADD COLUMN "ask" text, ADD COLUMN "ask_name" text;
--> statement-breakpoint
ALTER TABLE "gym_lead_enquiries"
  ADD CONSTRAINT "gym_lead_enquiries_ask_check"
    CHECK (("ask" IS NULL AND "ask_name" IS NULL) OR ("ask" IN ('join','trial') AND char_length("ask_name") BETWEEN 1 AND 80));
--> statement-breakpoint
-- `wants_full_name` is the name typed with that Join, which may not be the lead's own: staff are told when it differs.
ALTER TABLE "gym_leads" ADD COLUMN "wants" text, ADD COLUMN "wants_type_id" uuid, ADD COLUMN "wants_name" text, ADD COLUMN "wants_at" timestamp with time zone,
  ADD COLUMN "wants_full_name" text;
--> statement-breakpoint
ALTER TABLE "gym_leads"
  ADD CONSTRAINT "gym_leads_wants_check"
    CHECK (("wants" IS NULL AND "wants_type_id" IS NULL AND "wants_name" IS NULL AND "wants_at" IS NULL AND "wants_full_name" IS NULL)
           OR ("wants" IN ('join','trial') AND char_length("wants_name") BETWEEN 1 AND 80 AND "wants_at" IS NOT NULL
               AND char_length("wants_full_name") BETWEEN 1 AND 120));
--> statement-breakpoint
-- The membership asked for, while the business still has it: its own, by the gym in the key.
ALTER TABLE "gym_leads"
  ADD CONSTRAINT "gym_leads_wants_type_fk" FOREIGN KEY ("gym_id", "wants_type_id")
    REFERENCES "gym_membership_types" ("gym_id", "id") ON DELETE SET NULL ("wants_type_id");
--> statement-breakpoint
CREATE INDEX "gym_leads_wants_idx" ON "gym_leads" ("gym_id") WHERE "wants" IS NOT NULL;

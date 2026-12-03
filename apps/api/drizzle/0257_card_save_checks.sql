-- A press of Save card whose answer from Square was lost (ROADMAP item 27, M8 of the money bugs). Forward-only. Hand-written,
-- as `0016` onwards are; its journal entry is part of this commit.
--
-- Square may have saved the card when its answer is lost, and the person is told it isn't saved. The card is marked at
-- Square with the press's own key; a quarter of an hour later the worker asks Square for a card with that mark that no record
-- holds and owes it its stop. Nothing about the person or the card is kept here: the business's Square account, the press's
-- key and times. A row that has been looked at is kept a week, so the same press sent again later is not kept as a card the
-- app has just told Square to stop.
CREATE TABLE "gym_card_save_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"environment" text NOT NULL,
	"account_id" text NOT NULL,
	"request_key" uuid NOT NULL,
	"pressed_at" timestamp with time zone NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"not_before" timestamp with time zone NOT NULL,
	"looked_at" timestamp with time zone,
	"stopped" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_card_save_checks_press_key" UNIQUE("gym_id","request_key"),
	CONSTRAINT "gym_card_save_checks_environment_check" CHECK ("environment" IN ('sandbox','production')),
	CONSTRAINT "gym_card_save_checks_account_check" CHECK ("account_id" ~ '^[A-Za-z0-9_-]{1,64}$'),
	CONSTRAINT "gym_card_save_checks_tries_check" CHECK ("tries" >= 0),
	CONSTRAINT "gym_card_save_checks_stopped_check" CHECK (NOT "stopped" OR "looked_at" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "gym_card_save_checks" ADD CONSTRAINT "gym_card_save_checks_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gym_card_save_checks_due_idx" ON "gym_card_save_checks" USING btree ("environment","not_before") WHERE "looked_at" IS NULL;

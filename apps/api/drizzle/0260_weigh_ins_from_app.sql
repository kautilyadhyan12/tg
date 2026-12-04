-- Weight from a smart scale, brought in through Google Health Connect (ROADMAP Stage 5 job 40c). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- The scale's own app saves each weighing in Health Connect, and the phone sends it here, where it is a weigh-in of its
-- own in the person's body history: `source` 'health_connect', with the app it came from, by its name as the phone showed
-- it ("Renpho", for "From Renpho" under it) and by its Android package name. Both or neither, and only for such a row:
-- every row before this one was logged or typed in KWAZO, and both stay empty for those.
--
-- A weighing the person removes from Body never comes back, from that app or any other: its removed id keeps when it was
-- weighed and what it weighed, so the same weighing saved by a second app is known again. Kept for a weigh-in from an app
-- only; both empty for every other removal.
ALTER TABLE "body_measurements" DROP CONSTRAINT "body_measurements_source_check";
--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_source_check" CHECK ("body_measurements"."source" IN ('manual','self_reported','health_connect'));
--> statement-breakpoint
ALTER TABLE "body_measurements" ADD COLUMN "from_app" text;
--> statement-breakpoint
ALTER TABLE "body_measurements" ADD COLUMN "from_package" text;
--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_from_app_check" CHECK (("body_measurements"."source" <> 'health_connect' AND "body_measurements"."from_app" IS NULL AND "body_measurements"."from_package" IS NULL) OR ("body_measurements"."source" = 'health_connect' AND "body_measurements"."from_app" IS NOT NULL AND "body_measurements"."from_package" IS NOT NULL AND char_length("body_measurements"."from_app") BETWEEN 1 AND 60 AND char_length("body_measurements"."from_package") BETWEEN 3 AND 255));
--> statement-breakpoint
ALTER TABLE "body_measurement_removed_ids" ADD COLUMN "measured_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "body_measurement_removed_ids" ADD COLUMN "weight_kg" numeric(5, 2);
--> statement-breakpoint
ALTER TABLE "body_measurement_removed_ids" ADD CONSTRAINT "body_measurement_removed_ids_weighing_check" CHECK (("body_measurement_removed_ids"."measured_at" IS NULL) = ("body_measurement_removed_ids"."weight_kg" IS NULL));

-- A person's photo goes to OpenAI only once they have agreed to that use of it (ROADMAP Stage 5 item 41n; Apple's guideline
-- 5.1.2(i)). `users.ai_food_photos_allowed`: a meal's or a label's photo, to name the food; `ai_community_photos_allowed`:
--   their own photo and a post's, to check it before other people see it. Whether they agree now; false for everybody until
--   they are asked. `consent_log` keeps each time they agreed, in the words they were shown, and each time they turned it off.
-- Forward-only. Hand-written; its journal entry is part of this commit.
ALTER TABLE "users" ADD COLUMN "ai_food_photos_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "ai_community_photos_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "consent_log" DROP CONSTRAINT "consent_log_purpose_check";--> statement-breakpoint
ALTER TABLE "consent_log" ADD CONSTRAINT "consent_log_purpose_check"
  CHECK ("purpose" IN ('sign_up','health_step','plan_screen','terms','privacy','parent','ai_food','ai_food_off','ai_community','ai_community_off'));

-- iPhone notifications (ROADMAP Stage 5 41j-ii; spec Part 6 §6). Forward-only.
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
-- A phone's notification address may now be an iPhone's, given by Apple: "ios" for Apple's own service (the App Store
-- and TestFlight), "ios-sandbox" for Apple's test service (a copy built for testing). An address works only with the
-- service that gave it, so the platform says which one the server asks. Every row kept today is Android's.
ALTER TABLE "push_tokens" DROP CONSTRAINT "push_tokens_platform_check";--> statement-breakpoint
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_platform_check" CHECK ("platform" IN ('android', 'ios', 'ios-sandbox'));

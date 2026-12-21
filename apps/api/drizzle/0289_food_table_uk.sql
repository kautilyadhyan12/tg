-- The UK's food table beside the US one (ROADMAP 43d; `rulings/2026-12-20-43-testers-plan.md`, "the regional foods the
-- list lacks"). Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- McCance and Widdowson's Composition of Foods Integrated Dataset 2021 (UK government, Open Government Licence v3.0) is
-- loaded by `tools/import-usda.ts` as a third release, `cofid`, so every row keeps where it came from. Nothing else
-- changes: a row of the two US releases reads as before.
ALTER TABLE "usda_foods" DROP CONSTRAINT "usda_foods_release_check";--> statement-breakpoint
ALTER TABLE "usda_foods" ADD CONSTRAINT "usda_foods_release_check" CHECK ("usda_foods"."release" IN ('sr_legacy', 'fndds', 'cofid'));

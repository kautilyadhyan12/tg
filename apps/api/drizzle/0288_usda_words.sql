-- The food list's words, for a typed word the list does not know (ROADMAP 43c; `rulings/2026-12-20-43-testers-plan.md`,
-- "a food is found however it is commonly spelt"). Forward-only. Hand-written, as `0016` onwards are; its journal entry is
-- part of this commit.
--
-- A tester typed "biriyani"; the list keeps the dish as "biryani", and the search, which matches whole words, found no
-- cooked dish. The search reads a word that finds nothing alone as the list word it nearly is (`usdaSpelling.ts`), and
-- this table is the list's words to compare with: every word of `search_text` (cut as `usdaWords.ts` cuts one: letters
-- and digits, a decimal point kept inside a number), and how many foods that can be priced use it. 3,252 words in the
-- loaded table on 2026-12-21. The importer writes it again in its own transaction (`usdaWordsRefresh`, the same
-- statement as below); this fills it for the rows already there. No extension: the comparing is done in TypeScript.
CREATE TABLE "usda_words" (
	"word" text PRIMARY KEY NOT NULL,
	"foods" integer NOT NULL,
	CONSTRAINT "usda_words_foods_check" CHECK ("foods" > 0)
);--> statement-breakpoint
INSERT INTO "usda_words" ("word", "foods")
SELECT m[1], count(DISTINCT f."fdc_id")::int
FROM "usda_foods" f, regexp_matches(f."search_text", '([[:alnum:]]+(\.[[:digit:]]+)*)', 'g') AS m
WHERE f."kcal" IS NOT NULL AND f."protein_g" IS NOT NULL AND f."carbs_g" IS NOT NULL AND f."fat_g" IS NOT NULL
GROUP BY m[1];

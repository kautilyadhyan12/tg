-- The look and colour of a business's own page (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11).
-- Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- One of four looks and one of nine colours, each a fixed list, and the parts the page shows in the business's order (a part
-- not listed is hidden). A page saved before this keeps how it looked: Clean, orange, every part in the first order.
ALTER TABLE "gym_pages" ADD COLUMN "look" text NOT NULL DEFAULT 'clean', ADD COLUMN "colour" text NOT NULL DEFAULT 'orange',
  ADD COLUMN "parts" text[] NOT NULL DEFAULT '{about,memberships,facilities,photos,hours}';
--> statement-breakpoint
ALTER TABLE "gym_pages"
  ADD CONSTRAINT "gym_pages_look_check" CHECK ("look" IN ('clean','bold','photo','calm')),
  ADD CONSTRAINT "gym_pages_colour_check" CHECK ("colour" IN ('orange','red','pink','purple','blue','teal','green','yellow','black')),
  ADD CONSTRAINT "gym_pages_parts_check" CHECK ("parts" <@ ARRAY['about','memberships','facilities','photos','hours']::text[] AND cardinality("parts") <= 5);

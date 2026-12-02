-- When Save card on Terminal's card step was first known to be on the Terminal (ROADMAP item 27, M6 of the money bugs).
-- Forward-only. Hand-written, as `0016` onwards are; its journal entry is part of this commit.
--
-- Square keeps a card step on the Terminal for its own five minutes from when it made it. An answer about it that is not
-- ours, or Square refusing to show it, is waited out until that time and a minute more are past, never ended at once as
-- "Not saved" while a card can still go in. The agreement's time is earlier than the step's when Square gave no answer
-- for a while after it, so the step's own time is kept: the first moment Square named it. A save older than this has
-- none, and the agreement's time stands for it, as before; nothing is back-filled.
ALTER TABLE "gym_terminal_card_saves" ADD COLUMN "save_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gym_terminal_card_saves" ADD CONSTRAINT "gym_terminal_card_saves_asked_check" CHECK ("save_asked_at" IS NULL OR "save_action_id" IS NOT NULL);

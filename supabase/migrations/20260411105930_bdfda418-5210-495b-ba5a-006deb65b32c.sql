
-- Add points column to game_history
ALTER TABLE public.game_history ADD COLUMN points integer NOT NULL DEFAULT 0;

-- Backfill existing rows based on placement
UPDATE public.game_history SET points = CASE
  WHEN placement = 1 THEN 10
  WHEN placement = 2 THEN 6
  WHEN placement = 3 THEN 3
  ELSE 1
END;

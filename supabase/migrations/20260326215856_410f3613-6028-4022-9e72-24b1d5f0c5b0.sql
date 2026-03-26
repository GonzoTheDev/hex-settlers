CREATE TABLE public.game_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  played_at timestamp with time zone NOT NULL DEFAULT now(),
  placement integer NOT NULL,
  player_count integer NOT NULL,
  elo_before integer NOT NULL,
  elo_after integer NOT NULL,
  elo_change integer NOT NULL,
  is_winner boolean NOT NULL DEFAULT false,
  map_size text,
  game_session_id uuid
);

ALTER TABLE public.game_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view game history"
  ON public.game_history FOR SELECT
  TO public
  USING (true);

CREATE INDEX idx_game_history_user_id ON public.game_history(user_id);
CREATE INDEX idx_game_history_played_at ON public.game_history(played_at DESC);

CREATE TABLE public.game_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL,
  host_name text NOT NULL,
  player_count int NOT NULL DEFAULT 0,
  map_size text,
  status text NOT NULL DEFAULT 'lobby',
  started_at timestamptz,
  ended_at timestamptz,
  winner_name text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.player_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_session_id uuid REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  player_name text NOT NULL,
  ip_address text,
  city text,
  region text,
  country text,
  is_returning boolean DEFAULT false,
  client_id text,
  joined_at timestamptz DEFAULT now()
);

CREATE TABLE public.blocked_ips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_address text NOT NULL UNIQUE,
  reason text,
  blocked_at timestamptz DEFAULT now()
);

CREATE TABLE public.known_visitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_address text NOT NULL UNIQUE,
  first_seen_at timestamptz DEFAULT now(),
  last_seen_at timestamptz DEFAULT now(),
  visit_count int DEFAULT 1
);

ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_ips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.known_visitors ENABLE ROW LEVEL SECURITY;

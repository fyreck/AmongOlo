CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'LOBBY', -- LOBBY | REVEAL | PLAYING | MEETING | VOTING | ENDED
  host_id text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{"impostors": 2, "cooldown": 45, "rooms": ["Cucina", "Garage", "Bagno", "Salotto", "Cantina"], "tasksPerPlayer": 4, "meetingTime": 120}'::jsonb,
  meeting_count int NOT NULL DEFAULT 0,
  meeting_reason text,
  meeting_ends_at timestamptz,
  sabotage_ends_at timestamptz,
  sabotage_defusers text[] NOT NULL DEFAULT '{}',
  winner text, -- CREW | IMPOSTORS
  win_reason text,
  round_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE players (
  id text PRIMARY KEY, -- UUID salvato in localStorage
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'CREW', -- CREW | IMPOSTOR
  status text NOT NULL DEFAULT 'ALIVE', -- ALIVE | BODY | GHOST
  is_host boolean NOT NULL DEFAULT false,
  emergency_used boolean NOT NULL DEFAULT false,
  last_kill_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  player_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  location text NOT NULL,
  minigame text NOT NULL, -- WIRES | TIMING | SEQUENCE | HOLD
  title text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  is_fake boolean NOT NULL DEFAULT false
);

CREATE TABLE votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  meeting_count int NOT NULL,
  voter_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  target_id text, -- NULL = SKIP
  UNIQUE(room_id, meeting_count, voter_id)
);

-- Disabilita RLS per V1 (evita blocchi silenziosi su Realtime)
ALTER TABLE rooms DISABLE ROW LEVEL SECURITY;
ALTER TABLE players DISABLE ROW LEVEL SECURITY;
ALTER TABLE tasks DISABLE ROW LEVEL SECURITY;
ALTER TABLE votes DISABLE ROW LEVEL SECURITY;

-- Concedi permessi SQL ai ruoli client (necessario per Publishable Key / ruolo anon)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rooms, public.players, public.tasks, public.votes TO anon, authenticated;

-- Attiva Supabase Realtime su tutte le tabelle
ALTER TABLE players REPLICA IDENTITY FULL;
ALTER TABLE votes REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE rooms, players, tasks, votes;
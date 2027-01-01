-- ============================================================
-- AmongOlo: Complete Secured Schema (RLS + Anonymous Auth)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'LOBBY', -- LOBBY | REVEAL | PLAYING | MEETING | VOTING | ENDED
  host_id text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{"impostors": 1, "cooldown": 45, "sabotageCooldown": 30, "sabotageDuration": 45, "emergencyCooldown": 30, "disabledMinigames": [], "rooms": ["Cucina", "Garage", "Bagno", "Salotto", "Cantina"], "tasksPerPlayer": 4, "meetingTime": 120}'::jsonb,
  meeting_count int NOT NULL DEFAULT 0,
  meeting_reason text,
  meeting_ends_at timestamptz,
  sabotage_ends_at timestamptz,
  sabotage_defusers text[] NOT NULL DEFAULT '{}',
  sabotage_hub_defused boolean NOT NULL DEFAULT false,
  last_sabotage_ended_at timestamptz,
  winner text, -- CREW | IMPOSTORS
  win_reason text,
  round_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.players (
  id text PRIMARY KEY, -- auth.uid()::text dell'utente anonimo Supabase
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'CREW', -- CREW | IMPOSTOR
  status text NOT NULL DEFAULT 'ALIVE', -- ALIVE | BODY | GHOST
  is_host boolean NOT NULL DEFAULT false,
  emergency_used boolean NOT NULL DEFAULT false,
  last_kill_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_id text NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  location text NOT NULL,
  second_location text,
  current_step int NOT NULL DEFAULT 1,
  total_steps int NOT NULL DEFAULT 1,
  minigame text NOT NULL, -- WIRES | TIMING | SEQUENCE | HOLD
  title text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  is_fake boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  meeting_count int NOT NULL,
  voter_id text NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  target_id text, -- NULL = SKIP
  UNIQUE(room_id, meeting_count, voter_id)
);

CREATE TABLE IF NOT EXISTS public.room_hubs (
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

-- Indici di copertura per foreign key e query RLS
CREATE INDEX IF NOT EXISTS players_room_id_idx ON public.players (room_id);
CREATE INDEX IF NOT EXISTS tasks_room_id_idx ON public.tasks (room_id);
CREATE INDEX IF NOT EXISTS tasks_player_id_idx ON public.tasks (player_id);
CREATE INDEX IF NOT EXISTS votes_voter_id_idx ON public.votes (voter_id);
CREATE INDEX IF NOT EXISTS room_hubs_user_id_idx ON public.room_hubs (user_id);

-- Schema privato per helper SECURITY DEFINER non esposti all'API
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_room_member(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.players p
        WHERE p.room_id = p_room_id
          AND p.id = (select auth.uid())::text
      )
      OR EXISTS (
        SELECT 1
        FROM public.room_hubs h
        WHERE h.room_id = p_room_id
          AND h.user_id = (select auth.uid())
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.is_room_host(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.rooms r
      WHERE r.id = p_room_id
        AND r.host_id = (select auth.uid())::text
    );
$$;

REVOKE ALL ON FUNCTION private.is_room_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_room_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_room_host(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_room_host(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.detach_player_from_other_rooms(
  p_user_id text,
  p_keep_room_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old_player record;
  v_old_room_status text;
  v_old_room_host_id text;
  v_next_host_id text;
BEGIN
  FOR v_old_player IN
    SELECT p.id, p.room_id, p.is_host
    FROM public.players p
    WHERE p.id = p_user_id
      AND (p_keep_room_id IS NULL OR p.room_id <> p_keep_room_id)
  LOOP
    SELECT r.status, r.host_id
    INTO v_old_room_status, v_old_room_host_id
    FROM public.rooms r
    WHERE r.id = v_old_player.room_id
    FOR UPDATE;

    DELETE FROM public.players p
    WHERE p.id = p_user_id
      AND p.room_id = v_old_player.room_id;

    IF (v_old_player.is_host OR v_old_room_host_id = p_user_id)
       AND v_old_room_status = 'LOBBY' THEN
      SELECT p.id
      INTO v_next_host_id
      FROM public.players p
      WHERE p.room_id = v_old_player.room_id
      ORDER BY p.created_at ASC, p.id ASC
      LIMIT 1;

      IF v_next_host_id IS NOT NULL THEN
        UPDATE public.players
        SET is_host = true
        WHERE id = v_next_host_id
          AND room_id = v_old_player.room_id;

        UPDATE public.rooms
        SET host_id = v_next_host_id
        WHERE id = v_old_player.room_id;
      ELSE
        DELETE FROM public.rooms
        WHERE id = v_old_player.room_id;
      END IF;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.detach_player_from_other_rooms(text, uuid) FROM PUBLIC, anon, authenticated;

-- Abilita Row-Level Security su tutte le tabelle pubbliche
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_hubs ENABLE ROW LEVEL SECURITY;

-- Revoca accesso anon/PUBLIC e applica privilegi minimi al ruolo authenticated
REVOKE ALL ON TABLE public.rooms, public.players, public.tasks, public.votes, public.room_hubs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.rooms, public.players, public.tasks, public.votes, public.room_hubs FROM authenticated;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.rooms TO authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.players TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.votes TO authenticated;
GRANT SELECT, DELETE ON TABLE public.room_hubs TO authenticated;

-- Policy RLS (TO authenticated, wrapper (select ...) per InitPlan caching)
CREATE POLICY rooms_select_member
  ON public.rooms
  FOR SELECT
  TO authenticated
  USING ((select private.is_room_member(id)));

CREATE POLICY rooms_update_host
  ON public.rooms
  FOR UPDATE
  TO authenticated
  USING ((select private.is_room_host(id)))
  WITH CHECK ((select private.is_room_host(id)));

CREATE POLICY players_select_member
  ON public.players
  FOR SELECT
  TO authenticated
  USING ((select private.is_room_member(room_id)));

CREATE POLICY players_update_host
  ON public.players
  FOR UPDATE
  TO authenticated
  USING ((select private.is_room_host(room_id)))
  WITH CHECK ((select private.is_room_host(room_id)));

CREATE POLICY players_delete_host_kick
  ON public.players
  FOR DELETE
  TO authenticated
  USING (
    (select private.is_room_host(room_id))
    AND id <> (select auth.uid())::text
  );

CREATE POLICY tasks_select_member
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING ((select private.is_room_member(room_id)));

CREATE POLICY tasks_insert_host
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_room_host(room_id)));

CREATE POLICY tasks_delete_host
  ON public.tasks
  FOR DELETE
  TO authenticated
  USING ((select private.is_room_host(room_id)));

CREATE POLICY votes_select_member
  ON public.votes
  FOR SELECT
  TO authenticated
  USING ((select private.is_room_member(room_id)));

CREATE POLICY votes_insert_self_alive
  ON public.votes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    voter_id = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.rooms r ON r.id = p.room_id
      WHERE p.room_id = votes.room_id
        AND p.id = (select auth.uid())::text
        AND p.status = 'ALIVE'
        AND r.status = 'MEETING'
        AND r.meeting_count = votes.meeting_count
    )
  );

CREATE POLICY votes_update_self_alive
  ON public.votes
  FOR UPDATE
  TO authenticated
  USING (
    voter_id = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.rooms r ON r.id = p.room_id
      WHERE p.room_id = votes.room_id
        AND p.id = (select auth.uid())::text
        AND p.status = 'ALIVE'
        AND r.status = 'MEETING'
        AND r.meeting_count = votes.meeting_count
    )
  )
  WITH CHECK (
    voter_id = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.rooms r ON r.id = p.room_id
      WHERE p.room_id = votes.room_id
        AND p.id = (select auth.uid())::text
        AND p.status = 'ALIVE'
        AND r.status = 'MEETING'
        AND r.meeting_count = votes.meeting_count
    )
  );

CREATE POLICY votes_delete_host
  ON public.votes
  FOR DELETE
  TO authenticated
  USING ((select private.is_room_host(room_id)));

CREATE POLICY room_hubs_select_self
  ON public.room_hubs
  FOR SELECT
  TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY room_hubs_delete_self
  ON public.room_hubs
  FOR DELETE
  TO authenticated
  USING (user_id = (select auth.uid()));

-- RPC SECURITY DEFINER per ciclo di vita stanza e azioni di gioco condivise
CREATE OR REPLACE FUNCTION public.create_room(
  p_nickname text,
  p_settings jsonb DEFAULT NULL
)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_name text;
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_hex text;
  v_code text;
  v_idx int;
  v_i int;
  v_attempt int;
  v_room public.rooms;
  v_settings jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  v_name := pg_catalog.btrim(coalesce(p_nickname, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'Inserisci il tuo nickname';
  END IF;
  v_name := pg_catalog.left(v_name, 30);

  v_settings := coalesce(
    p_settings,
    '{"impostors": 1, "cooldown": 45, "sabotageCooldown": 30, "sabotageDuration": 45, "emergencyCooldown": 30, "disabledMinigames": [], "rooms": ["Cucina", "Garage", "Bagno", "Salotto", "Cantina"], "tasksPerPlayer": 4, "meetingTime": 120}'::jsonb
  );

  FOR v_attempt IN 1..10 LOOP
    v_hex := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
    v_code := '';
    FOR v_i IN 1..4 LOOP
      v_idx := (('x' || pg_catalog.substr(v_hex, (v_i - 1) * 2 + 1, 2))::bit(8)::int % pg_catalog.length(v_alphabet)) + 1;
      v_code := v_code || pg_catalog.substr(v_alphabet, v_idx, 1);
    END LOOP;

    BEGIN
      INSERT INTO public.rooms (code, host_id, status, settings)
      VALUES (v_code, v_uid::text, 'LOBBY', v_settings)
      RETURNING * INTO v_room;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      v_room := NULL;
    END;
  END LOOP;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Impossibile generare un codice stanza valido';
  END IF;

  PERFORM private.detach_player_from_other_rooms(v_uid::text, v_room.id);

  INSERT INTO public.players (
    id, room_id, name, role, status, is_host, emergency_used, last_kill_at
  )
  VALUES (
    v_uid::text, v_room.id, v_name, 'CREW', 'ALIVE', true, false, NULL
  );

  RETURN NEXT v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_room_as_player(
  p_code text,
  p_nickname text
)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_code text;
  v_name text;
  v_room public.rooms;
  v_existing public.players;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  v_code := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  IF pg_catalog.length(v_code) <> 4 THEN
    RAISE EXCEPTION 'Inserisci un codice stanza di 4 caratteri';
  END IF;

  v_name := pg_catalog.btrim(coalesce(p_nickname, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'Inserisci il tuo nickname';
  END IF;
  v_name := pg_catalog.left(v_name, 30);

  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = v_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stanza non trovata';
  END IF;

  SELECT * INTO v_existing
  FROM public.players
  WHERE id = v_uid::text AND room_id = v_room.id;

  IF FOUND THEN
    IF v_room.status = 'LOBBY' AND v_existing.name <> v_name THEN
      UPDATE public.players
      SET name = v_name
      WHERE id = v_uid::text AND room_id = v_room.id;
    END IF;
    RETURN NEXT v_room;
    RETURN;
  END IF;

  IF v_room.status <> 'LOBBY' THEN
    RAISE EXCEPTION 'Partita già avviata';
  END IF;

  PERFORM private.detach_player_from_other_rooms(v_uid::text, v_room.id);

  INSERT INTO public.players (
    id, room_id, name, role, status, is_host, emergency_used, last_kill_at
  )
  VALUES (
    v_uid::text, v_room.id, v_name, 'CREW', 'ALIVE', false, false, NULL
  );

  RETURN NEXT v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_room_as_hub(p_code text)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_code text;
  v_room public.rooms;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  v_code := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  IF pg_catalog.length(v_code) <> 4 THEN
    RAISE EXCEPTION 'Inserisci un codice stanza di 4 caratteri';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = v_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stanza non trovata';
  END IF;

  DELETE FROM public.room_hubs
  WHERE user_id = v_uid AND room_id <> v_room.id;

  INSERT INTO public.room_hubs (room_id, user_id)
  VALUES (v_room.id, v_uid)
  ON CONFLICT (room_id, user_id) DO NOTHING;

  RETURN NEXT v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_room(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_player public.players;
  v_room public.rooms;
  v_next_host_id text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE id = v_uid::text AND room_id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Giocatore non presente nella stanza';
  END IF;

  DELETE FROM public.players
  WHERE id = v_uid::text AND room_id = p_room_id;

  IF (v_room.host_id = v_uid::text OR v_player.is_host)
     AND v_room.status = 'LOBBY' THEN
    SELECT id INTO v_next_host_id
    FROM public.players
    WHERE room_id = p_room_id
    ORDER BY created_at ASC, id ASC
    LIMIT 1;

    IF v_next_host_id IS NOT NULL THEN
      UPDATE public.players
      SET is_host = true
      WHERE id = v_next_host_id AND room_id = p_room_id;

      UPDATE public.rooms
      SET host_id = v_next_host_id
      WHERE id = p_room_id;
    ELSE
      DELETE FROM public.rooms
      WHERE id = p_room_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_hub(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  DELETE FROM public.room_hubs
  WHERE room_id = p_room_id AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_and_apply_victory(p_room_id uuid)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room public.rooms;
  v_real_total int;
  v_real_completed int;
  v_total_players int;
  v_alive_impostors int;
  v_alive_crew int;
  v_winner text;
  v_reason text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  IF NOT private.is_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Non autorizzato';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND OR v_room.status NOT IN ('PLAYING', 'VOTING') THEN
    RETURN;
  END IF;

  SELECT
    count(*) FILTER (WHERE NOT is_fake),
    count(*) FILTER (WHERE NOT is_fake AND completed)
  INTO v_real_total, v_real_completed
  FROM public.tasks
  WHERE room_id = p_room_id;

  SELECT
    count(*),
    count(*) FILTER (WHERE role = 'IMPOSTOR' AND status = 'ALIVE'),
    count(*) FILTER (WHERE role = 'CREW' AND status = 'ALIVE')
  INTO v_total_players, v_alive_impostors, v_alive_crew
  FROM public.players
  WHERE room_id = p_room_id;

  IF v_real_total > 0 AND v_real_completed = v_real_total THEN
    v_winner := 'CREW';
    v_reason := 'Tutte le missioni completate';
  ELSIF v_alive_impostors = 0 AND v_total_players > 0 THEN
    v_winner := 'CREW';
    v_reason := 'Tutti gli impostori eliminati';
  ELSIF v_alive_impostors >= v_alive_crew AND v_alive_impostors > 0 THEN
    v_winner := 'IMPOSTORS';
    v_reason := 'Gli impostori hanno raggiunto la parità';
  ELSE
    RETURN;
  END IF;

  UPDATE public.rooms
  SET
    status = 'ENDED',
    winner = v_winner,
    win_reason = v_reason,
    sabotage_ends_at = NULL,
    sabotage_defusers = '{}',
    sabotage_hub_defused = false,
    last_sabotage_ended_at = NULL
  WHERE id = p_room_id
    AND status IN ('PLAYING', 'VOTING')
  RETURNING * INTO v_room;

  IF FOUND THEN
    RETURN NEXT v_room;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_task(
  p_task_id uuid,
  p_room_id uuid
)
RETURNS SETOF public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room_status text;
  v_task public.tasks;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT status INTO v_room_status
  FROM public.rooms
  WHERE id = p_room_id;

  IF v_room_status IS DISTINCT FROM 'PLAYING' THEN
    RAISE EXCEPTION 'Il round non è attivo';
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = p_task_id
    AND room_id = p_room_id
    AND player_id = v_uid::text
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task non trovata o non autorizzata';
  END IF;

  IF v_task.completed THEN
    RETURN NEXT v_task;
    RETURN;
  END IF;

  IF v_task.current_step < v_task.total_steps THEN
    UPDATE public.tasks
    SET current_step = v_task.current_step + 1
    WHERE id = p_task_id
      AND room_id = p_room_id
      AND player_id = v_uid::text
    RETURNING * INTO v_task;
    RETURN NEXT v_task;
    RETURN;
  END IF;

  UPDATE public.tasks
  SET completed = true
  WHERE id = p_task_id
    AND room_id = p_room_id
    AND player_id = v_uid::text
  RETURNING * INTO v_task;

  IF NOT v_task.is_fake THEN
    PERFORM public.check_and_apply_victory(p_room_id);
  END IF;

  RETURN NEXT v_task;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_player_as_body(p_room_id uuid)
RETURNS SETOF public.players
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room_status text;
  v_player public.players;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT status INTO v_room_status
  FROM public.rooms
  WHERE id = p_room_id;

  IF v_room_status IS DISTINCT FROM 'PLAYING' THEN
    RAISE EXCEPTION 'Il round non è attivo';
  END IF;

  UPDATE public.players
  SET status = 'BODY'
  WHERE id = v_uid::text
    AND room_id = p_room_id
    AND role = 'CREW'
    AND status = 'ALIVE'
  RETURNING * INTO v_player;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Impossibile aggiornare stato giocatore';
  END IF;

  PERFORM public.check_and_apply_victory(p_room_id);

  RETURN NEXT v_player;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_impostor_kill(p_room_id uuid)
RETURNS SETOF public.players
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room_status text;
  v_player public.players;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT status INTO v_room_status
  FROM public.rooms
  WHERE id = p_room_id;

  IF v_room_status IS DISTINCT FROM 'PLAYING' THEN
    RAISE EXCEPTION 'Il round non è attivo';
  END IF;

  UPDATE public.players
  SET last_kill_at = pg_catalog.now()
  WHERE id = v_uid::text
    AND room_id = p_room_id
    AND role = 'IMPOSTOR'
    AND status = 'ALIVE'
  RETURNING * INTO v_player;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Impossibile registrare kill';
  END IF;

  RETURN NEXT v_player;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_sabotage(p_room_id uuid)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_is_alive_impostor boolean;
  v_room public.rooms;
  v_sabotage_cooldown int;
  v_sabotage_duration int;
  v_anchor timestamptz;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.players
    WHERE id = v_uid::text
      AND room_id = p_room_id
      AND role = 'IMPOSTOR'
      AND status = 'ALIVE'
  ) INTO v_is_alive_impostor;

  IF NOT v_is_alive_impostor THEN
    RAISE EXCEPTION 'Solo gli impostori in vita possono avviare un sabotaggio';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND OR v_room.status <> 'PLAYING' OR v_room.sabotage_ends_at IS NOT NULL THEN
    RAISE EXCEPTION 'Sabotaggio già attivo o round terminato';
  END IF;

  v_sabotage_cooldown := greatest(
    0,
    coalesce(nullif(pg_catalog.btrim(coalesce(v_room.settings->>'sabotageCooldown', '')), '')::int, 30)
  );
  v_sabotage_duration := greatest(
    1,
    coalesce(nullif(pg_catalog.btrim(coalesce(v_room.settings->>'sabotageDuration', '')), '')::int, 45)
  );

  IF v_room.round_started_at IS NOT NULL AND v_room.last_sabotage_ended_at IS NOT NULL THEN
    v_anchor := greatest(v_room.round_started_at, v_room.last_sabotage_ended_at);
  ELSE
    v_anchor := coalesce(v_room.last_sabotage_ended_at, v_room.round_started_at);
  END IF;

  IF v_sabotage_cooldown > 0
     AND v_anchor IS NOT NULL
     AND pg_catalog.now() + interval '1 second' < v_anchor + pg_catalog.make_interval(secs => v_sabotage_cooldown) THEN
    RAISE EXCEPTION 'Cooldown sabotaggio attivo';
  END IF;

  UPDATE public.rooms
  SET
    sabotage_ends_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_sabotage_duration),
    sabotage_defusers = '{}',
    sabotage_hub_defused = false
  WHERE id = p_room_id
    AND status = 'PLAYING'
    AND sabotage_ends_at IS NULL
  RETURNING * INTO v_room;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sabotaggio già attivo o round terminato';
  END IF;

  RETURN NEXT v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_sabotage_defuser(p_room_id uuid)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_is_alive_crew boolean;
  v_room public.rooms;
  v_valid text[];
  v_next text[];
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.players
    WHERE id = v_uid::text
      AND room_id = p_room_id
      AND role = 'CREW'
      AND status = 'ALIVE'
  ) INTO v_is_alive_crew;

  IF NOT v_is_alive_crew THEN
    RAISE EXCEPTION 'Solo i civili in vita possono disinnescare il sabotaggio';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stanza non trovata';
  END IF;

  IF v_room.status <> 'PLAYING' OR v_room.sabotage_ends_at IS NULL THEN
    RETURN NEXT v_room;
    RETURN;
  END IF;

  SELECT coalesce(pg_catalog.array_agg(DISTINCT d.id), '{}'::text[])
  INTO v_valid
  FROM pg_catalog.unnest(coalesce(v_room.sabotage_defusers, '{}'::text[])) AS d(id)
  JOIN public.players p
    ON p.id = d.id
   AND p.room_id = p_room_id
   AND p.role = 'CREW'
   AND p.status = 'ALIVE';

  IF v_uid::text = ANY(v_valid) THEN
    v_next := pg_catalog.array_remove(v_valid, v_uid::text);
  ELSE
    v_next := pg_catalog.array_append(v_valid, v_uid::text);
  END IF;

  IF coalesce(pg_catalog.array_length(v_next, 1), 0) >= 2
     AND v_room.sabotage_hub_defused THEN
    UPDATE public.rooms
    SET
      sabotage_ends_at = NULL,
      sabotage_defusers = '{}',
      sabotage_hub_defused = false,
      last_sabotage_ended_at = pg_catalog.now()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.rooms
    SET sabotage_defusers = v_next
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN NEXT v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_hub_sabotage_defuse(p_room_id uuid)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_is_hub boolean;
  v_room public.rooms;
  v_valid text[];
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.room_hubs
    WHERE room_id = p_room_id
      AND user_id = v_uid
  ) INTO v_is_hub;

  IF NOT v_is_hub THEN
    RAISE EXCEPTION 'Solo l''Hub Tavolo può confermare il disinnesco';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stanza non trovata';
  END IF;

  IF v_room.status <> 'PLAYING' OR v_room.sabotage_ends_at IS NULL THEN
    RETURN NEXT v_room;
    RETURN;
  END IF;

  SELECT coalesce(pg_catalog.array_agg(DISTINCT d.id), '{}'::text[])
  INTO v_valid
  FROM pg_catalog.unnest(coalesce(v_room.sabotage_defusers, '{}'::text[])) AS d(id)
  JOIN public.players p
    ON p.id = d.id
   AND p.room_id = p_room_id
   AND p.role = 'CREW'
   AND p.status = 'ALIVE';

  IF coalesce(pg_catalog.array_length(v_valid, 1), 0) >= 2 THEN
    UPDATE public.rooms
    SET
      sabotage_ends_at = NULL,
      sabotage_defusers = '{}',
      sabotage_hub_defused = false,
      last_sabotage_ended_at = pg_catalog.now()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.rooms
    SET
      sabotage_defusers = v_valid,
      sabotage_hub_defused = true
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN NEXT v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_match_by_sabotage(p_room_id uuid)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room public.rooms;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  IF NOT private.is_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Non autorizzato';
  END IF;

  UPDATE public.rooms
  SET
    status = 'ENDED',
    winner = 'IMPOSTORS',
    win_reason = 'Sabotaggio riuscito',
    sabotage_ends_at = NULL,
    sabotage_defusers = '{}',
    sabotage_hub_defused = false,
    last_sabotage_ended_at = NULL
  WHERE id = p_room_id
    AND status = 'PLAYING'
    AND sabotage_ends_at IS NOT NULL
    AND sabotage_ends_at <= pg_catalog.now() + interval '2 seconds'
  RETURNING * INTO v_room;

  IF FOUND THEN
    RETURN NEXT v_room;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.call_meeting(
  p_room_id uuid,
  p_reason text,
  p_is_emergency boolean
)
RETURNS SETOF public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_player public.players;
  v_is_player boolean := false;
  v_is_hub boolean := false;
  v_room public.rooms;
  v_emergency_cooldown int;
  v_meeting_seconds int;
  v_reason text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Non autenticato';
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE id = v_uid::text AND room_id = p_room_id;

  IF FOUND THEN
    v_is_player := true;
  ELSE
    SELECT EXISTS (
      SELECT 1
      FROM public.room_hubs
      WHERE room_id = p_room_id AND user_id = v_uid
    ) INTO v_is_hub;
  END IF;

  IF NOT v_is_player AND NOT v_is_hub THEN
    RAISE EXCEPTION 'Non autorizzato';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND OR v_room.status <> 'PLAYING' THEN
    RETURN;
  END IF;

  IF v_is_player THEN
    IF v_player.status <> 'ALIVE' THEN
      RAISE EXCEPTION 'Solo i giocatori in vita possono chiamare una riunione';
    END IF;
    IF p_is_emergency THEN
      RAISE EXCEPTION 'La riunione d''emergenza può essere chiamata solo dall''Hub Tavolo';
    END IF;
  ELSE
    IF p_is_emergency AND v_room.sabotage_ends_at IS NOT NULL THEN
      RAISE EXCEPTION 'Impossibile chiamare emergenza durante un sabotaggio';
    END IF;
    v_emergency_cooldown := greatest(
      0,
      coalesce(nullif(pg_catalog.btrim(coalesce(v_room.settings->>'emergencyCooldown', '')), '')::int, 30)
    );
    IF p_is_emergency
       AND v_emergency_cooldown > 0
       AND v_room.round_started_at IS NOT NULL
       AND pg_catalog.now() + interval '1 second' < v_room.round_started_at + pg_catalog.make_interval(secs => v_emergency_cooldown) THEN
      RAISE EXCEPTION 'Cooldown emergenza attivo';
    END IF;
  END IF;

  -- GREATEST è un costrutto SQL, non una funzione di pg_catalog: niente prefisso
  v_meeting_seconds := greatest(
    5,
    coalesce(nullif(pg_catalog.btrim(coalesce(v_room.settings->>'meetingTime', '')), '')::int, 120)
  );
  v_reason := coalesce(
    nullif(pg_catalog.btrim(coalesce(p_reason, '')), ''),
    'Riunione d''emergenza'
  );

  UPDATE public.rooms
  SET
    status = 'MEETING',
    meeting_count = meeting_count + 1,
    meeting_reason = v_reason,
    meeting_ends_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_meeting_seconds),
    sabotage_ends_at = NULL,
    sabotage_defusers = '{}',
    sabotage_hub_defused = false,
    last_sabotage_ended_at = NULL
  WHERE id = p_room_id
    AND status = 'PLAYING'
  RETURNING * INTO v_room;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.players
  SET status = 'GHOST'
  WHERE room_id = p_room_id AND status = 'BODY';

  RETURN NEXT v_room;
END;
$$;

REVOKE ALL ON FUNCTION public.create_room(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room(text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.join_room_as_player(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_as_player(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.join_room_as_hub(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_as_hub(text) TO authenticated;

REVOKE ALL ON FUNCTION public.leave_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_room(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.leave_hub(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_hub(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.check_and_apply_victory(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_and_apply_victory(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.mark_player_as_body(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_player_as_body(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.record_impostor_kill(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_impostor_kill(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.start_sabotage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_sabotage(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_sabotage_defuser(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_sabotage_defuser(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_hub_sabotage_defuse(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_hub_sabotage_defuse(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.end_match_by_sabotage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_match_by_sabotage(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.call_meeting(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_meeting(uuid, text, boolean) TO authenticated;

-- Attiva Supabase Realtime su tutte le tabelle di gioco
ALTER TABLE public.players REPLICA IDENTITY FULL;
ALTER TABLE public.votes REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms, public.players, public.tasks, public.votes;

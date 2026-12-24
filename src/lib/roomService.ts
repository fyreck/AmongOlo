import { evaluateVictory, tallyMeetingVotes } from '@/lib/gameRules';
import { requireSupabase } from '@/lib/supabase';
import { MINIGAMES } from '@/minigames/registry';
import {
  DEFAULT_ROOM_SETTINGS,
  MEETING_RESULT_DURATION_SECONDS,
  MIN_PLAYERS_TO_START,
  SABOTAGE_DURATION_SECONDS,
  getMaxImpostorsForPlayers,
  normalizeRoomSettings,
  type Player,
  type Room,
  type RoomSettings,
  type RoomStatus,
  type Task,
  type Vote,
} from '@/types';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_CREATE_ATTEMPTS = 5;

export interface RoomSnapshot {
  room: Room;
  players: Player[];
  tasks: Task[];
  votes: Vote[];
}

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) {
    return 0;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

function pickDistinctItems<T>(items: readonly T[], count: number): T[] {
  const result: T[] = [];
  if (items.length === 0 || count <= 0) {
    return result;
  }

  while (result.length < count) {
    const batch = shuffleArray(items);
    for (const item of batch) {
      if (result.length >= count) {
        break;
      }
      result.push(item);
    }
  }

  return result;
}

function pickDistinctRooms(rooms: readonly string[], count: number): string[] {
  const seen = new Set<string>();
  const uniquePool: string[] = [];

  for (const room of rooms) {
    const trimmed = room.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      uniquePool.push(trimmed);
    }
  }

  const basePool =
    uniquePool.length > 0 ? uniquePool : [...DEFAULT_ROOM_SETTINGS.rooms];
  const result: string[] = [];

  while (result.length < count) {
    const batch = shuffleArray(basePool);
    for (const item of batch) {
      if (result.length >= count) {
        break;
      }
      result.push(item);
    }
  }

  return result;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}

export function normalizeRoom(row: Room): Room {
  return {
    ...row,
    code: row.code.toUpperCase(),
    settings: normalizeRoomSettings(row.settings),
    sabotage_defusers: Array.isArray(row.sabotage_defusers)
      ? row.sabotage_defusers
      : [],
  };
}

export async function fetchRoomByCode(code: string): Promise<Room | null> {
  const client = requireSupabase();
  const normalizedCode = code.trim().toUpperCase();
  if (normalizedCode.length !== 4) {
    return null;
  }

  const { data, error } = await client
    .from('rooms')
    .select('*')
    .eq('code', normalizedCode)
    .maybeSingle();

  if (error) {
    throw new Error(`Errore lettura stanza: ${error.message}`);
  }

  return data ? normalizeRoom(data as Room) : null;
}

export async function fetchPlayersByRoomId(roomId: string): Promise<Player[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('players')
    .select('*')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Errore lettura giocatori: ${error.message}`);
  }

  return (data ?? []) as Player[];
}

export async function fetchTasksByRoomId(roomId: string): Promise<Task[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tasks')
    .select('*')
    .eq('room_id', roomId)
    .order('id', { ascending: true });

  if (error) {
    console.error('[AmongOlo:fetchTasksByRoomId] Errore Supabase:', error);
    throw new Error(`Errore lettura task: ${error.message}`);
  }

  return (data ?? []) as Task[];
}

export async function fetchVotesByRoomId(roomId: string): Promise<Vote[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('votes')
    .select('*')
    .eq('room_id', roomId)
    .order('id', { ascending: true });

  if (error) {
    console.error('[AmongOlo:fetchVotesByRoomId] Errore Supabase:', error);
    throw new Error(`Errore lettura voti: ${error.message}`);
  }

  return (data ?? []) as Vote[];
}

export async function fetchRoomSnapshot(code: string): Promise<RoomSnapshot | null> {
  const room = await fetchRoomByCode(code);
  if (!room) {
    return null;
  }

  try {
    const [players, tasks, votes] = await Promise.all([
      fetchPlayersByRoomId(room.id),
      fetchTasksByRoomId(room.id),
      fetchVotesByRoomId(room.id),
    ]);
    return { room, players, tasks, votes };
  } catch (err) {
    console.error('[AmongOlo:fetchRoomSnapshot] Errore lettura snapshot:', err);
    throw err;
  }
}

export async function createRoomWithHost(
  playerId: string,
  nickname: string,
): Promise<RoomSnapshot> {
  const client = requireSupabase();
  const trimmedName = nickname.trim();
  if (!trimmedName) {
    throw new Error('Inserisci il tuo nickname');
  }

  let createdRoom: Room | null = null;
  let lastErrorMessage = 'Impossibile generare un codice stanza valido';

  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt += 1) {
    const code = generateRoomCode();
    const { data, error } = await client
      .from('rooms')
      .insert({
        code,
        host_id: playerId,
        status: 'LOBBY',
        settings: DEFAULT_ROOM_SETTINGS,
      })
      .select('*')
      .single();

    if (!error && data) {
      createdRoom = normalizeRoom(data as Room);
      break;
    }

    if (error?.code === '23505') {
      continue;
    }

    lastErrorMessage = error?.message ?? lastErrorMessage;
    throw new Error(`Errore creazione stanza: ${lastErrorMessage}`);
  }

  if (!createdRoom) {
    throw new Error(`Errore creazione stanza: ${lastErrorMessage}`);
  }

  const { error: playerError } = await client.from('players').upsert(
    {
      id: playerId,
      room_id: createdRoom.id,
      name: trimmedName,
      role: 'CREW',
      status: 'ALIVE',
      is_host: true,
      emergency_used: false,
      last_kill_at: null,
    },
    { onConflict: 'id' },
  );

  if (playerError) {
    await client.from('rooms').delete().eq('id', createdRoom.id);
    throw new Error(`Errore registrazione host: ${playerError.message}`);
  }

  const players = await fetchPlayersByRoomId(createdRoom.id);
  return { room: createdRoom, players, tasks: [], votes: [] };
}

export async function joinRoomAsPlayer(
  code: string,
  playerId: string,
  nickname: string,
): Promise<RoomSnapshot> {
  const client = requireSupabase();
  const normalizedCode = code.trim().toUpperCase();
  const trimmedName = nickname.trim();

  if (normalizedCode.length !== 4) {
    throw new Error('Inserisci un codice stanza di 4 caratteri');
  }
  if (!trimmedName) {
    throw new Error('Inserisci il tuo nickname');
  }

  const snapshot = await fetchRoomSnapshot(normalizedCode);
  if (!snapshot) {
    throw new Error('Stanza non trovata');
  }

  const { room, players, tasks, votes } = snapshot;
  const existingPlayer = players.find((p) => p.id === playerId);

  if (existingPlayer) {
    if (room.status === 'LOBBY' && existingPlayer.name !== trimmedName) {
      const { error: updateError } = await client
        .from('players')
        .update({ name: trimmedName })
        .eq('id', playerId)
        .eq('room_id', room.id);

      if (updateError) {
        throw new Error(`Errore aggiornamento nickname: ${updateError.message}`);
      }
      const updatedPlayers = await fetchPlayersByRoomId(room.id);
      return { room, players: updatedPlayers, tasks, votes };
    }
    return snapshot;
  }

  if (room.status !== 'LOBBY') {
    throw new Error('Partita già avviata');
  }

  const { error: upsertError } = await client.from('players').upsert(
    {
      id: playerId,
      room_id: room.id,
      name: trimmedName,
      role: 'CREW',
      status: 'ALIVE',
      is_host: false,
      emergency_used: false,
      last_kill_at: null,
    },
    { onConflict: 'id' },
  );

  if (upsertError) {
    throw new Error(`Errore ingresso in stanza: ${upsertError.message}`);
  }

  const updatedPlayers = await fetchPlayersByRoomId(room.id);
  return { room, players: updatedPlayers, tasks, votes };
}

export async function joinRoomAsHub(code: string): Promise<RoomSnapshot> {
  const normalizedCode = code.trim().toUpperCase();
  if (normalizedCode.length !== 4) {
    throw new Error('Inserisci un codice stanza di 4 caratteri');
  }

  const snapshot = await fetchRoomSnapshot(normalizedCode);
  if (!snapshot) {
    throw new Error('Stanza non trovata');
  }

  return snapshot;
}

export async function kickPlayer(
  roomId: string,
  targetPlayerId: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('players')
    .delete()
    .eq('id', targetPlayerId)
    .eq('room_id', roomId);

  if (error) {
    throw new Error(`Errore rimozione giocatore: ${error.message}`);
  }
}

export async function leaveRoom(
  room: Room,
  playerId: string,
  currentPlayers: Player[],
): Promise<void> {
  const client = requireSupabase();
  const self = currentPlayers.find((p) => p.id === playerId);
  const wasHost = room.host_id === playerId || Boolean(self?.is_host);

  const { error: deleteError } = await client
    .from('players')
    .delete()
    .eq('id', playerId)
    .eq('room_id', room.id);

  if (deleteError) {
    throw new Error(`Errore uscita dalla stanza: ${deleteError.message}`);
  }

  if (wasHost && room.status === 'LOBBY') {
    const remaining = currentPlayers.filter((p) => p.id !== playerId);
    if (remaining.length > 0) {
      const nextHost = remaining[0];
      const { error: promoteError } = await client
        .from('players')
        .update({ is_host: true })
        .eq('id', nextHost.id)
        .eq('room_id', room.id);

      if (promoteError) {
        throw new Error(`Errore trasferimento host: ${promoteError.message}`);
      }

      const { error: roomError } = await client
        .from('rooms')
        .update({ host_id: nextHost.id })
        .eq('id', room.id);

      if (roomError) {
        throw new Error(`Errore aggiornamento host stanza: ${roomError.message}`);
      }
    } else {
      await client.from('rooms').delete().eq('id', room.id);
    }
  }
}

export async function updateRoomSettings(
  roomId: string,
  settings: RoomSettings,
): Promise<Room> {
  const client = requireSupabase();
  const normalized = normalizeRoomSettings(settings);
  const { data, error } = await client
    .from('rooms')
    .update({ settings: normalized })
    .eq('id', roomId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      `Errore salvataggio impostazioni: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  return normalizeRoom(data as Room);
}

export async function updateRoomStatus(
  roomId: string,
  status: RoomStatus,
): Promise<Room> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('rooms')
    .update({ status })
    .eq('id', roomId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      `Errore aggiornamento stato partita: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  return normalizeRoom(data as Room);
}

export async function startMatch(room: Room): Promise<RoomSnapshot> {
  const client = requireSupabase();

  const { data: freshRoomData, error: freshRoomError } = await client
    .from('rooms')
    .select('*')
    .eq('id', room.id)
    .single();

  if (freshRoomError || !freshRoomData) {
    console.error('[AmongOlo:startMatch] Errore lettura stanza:', freshRoomError);
    throw new Error(
      `Errore lettura stanza: ${freshRoomError?.message ?? 'Risposta vuota'}`,
    );
  }

  const freshRoom = normalizeRoom(freshRoomData as Room);
  const safeSettings = normalizeRoomSettings(freshRoom.settings);
  const players = await fetchPlayersByRoomId(freshRoom.id);

  if (players.length < MIN_PLAYERS_TO_START) {
    throw new Error(
      `Servono almeno ${MIN_PLAYERS_TO_START} giocatori per avviare`,
    );
  }

  const maxImpostors = getMaxImpostorsForPlayers(players.length);
  const impostorCount = Math.min(safeSettings.impostors, maxImpostors);
  const effectiveSettings: RoomSettings =
    safeSettings.impostors > maxImpostors
      ? { ...safeSettings, impostors: impostorCount }
      : safeSettings;
  const shuffledPlayers = shuffleArray(players);
  const impostorIds = shuffledPlayers.slice(0, impostorCount).map((p) => p.id);
  const crewIds = shuffledPlayers.slice(impostorCount).map((p) => p.id);
  const impostorSet = new Set(impostorIds);

  const [delTasksRes, delVotesRes] = await Promise.all([
    client.from('tasks').delete().eq('room_id', freshRoom.id),
    client.from('votes').delete().eq('room_id', freshRoom.id),
  ]);

  if (delTasksRes.error) {
    console.error(
      '[AmongOlo:startMatch] Errore pulizia task precedenti:',
      delTasksRes.error,
    );
    throw new Error(`Errore pulizia task precedenti: ${delTasksRes.error.message}`);
  }
  if (delVotesRes.error) {
    console.error(
      '[AmongOlo:startMatch] Errore pulizia voti precedenti:',
      delVotesRes.error,
    );
    throw new Error(`Errore pulizia voti precedenti: ${delVotesRes.error.message}`);
  }

  const resetPlayerFields = {
    status: 'ALIVE' as const,
    emergency_used: false,
    last_kill_at: null,
  };

  if (impostorIds.length > 0) {
    const { error } = await client
      .from('players')
      .update({ ...resetPlayerFields, role: 'IMPOSTOR' })
      .eq('room_id', freshRoom.id)
      .in('id', impostorIds);
    if (error) {
      console.error('[AmongOlo:startMatch] Errore assegnazione impostori:', error);
      throw new Error(`Errore assegnazione impostori: ${error.message}`);
    }
  }

  if (crewIds.length > 0) {
    const { error } = await client
      .from('players')
      .update({ ...resetPlayerFields, role: 'CREW' })
      .eq('room_id', freshRoom.id)
      .in('id', crewIds);
    if (error) {
      console.error('[AmongOlo:startMatch] Errore assegnazione civili:', error);
      throw new Error(`Errore assegnazione civili: ${error.message}`);
    }
  }

  const availableRooms =
    Array.isArray(safeSettings.rooms) && safeSettings.rooms.length > 0
      ? safeSettings.rooms
      : [...DEFAULT_ROOM_SETTINGS.rooms];
  const tasksPerPlayer =
    typeof safeSettings.tasksPerPlayer === 'number' &&
    Number.isFinite(safeSettings.tasksPerPlayer) &&
    safeSettings.tasksPerPlayer >= 1
      ? Math.round(safeSettings.tasksPerPlayer)
      : DEFAULT_ROOM_SETTINGS.tasksPerPlayer;

  const tasksToInsert: Array<Omit<Task, 'id'>> = [];

  for (const player of players) {
    const isFake = impostorSet.has(player.id);
    const assignedRooms = pickDistinctRooms(availableRooms, tasksPerPlayer);
    const assignedMinigames = pickDistinctItems(MINIGAMES, tasksPerPlayer);

    for (let i = 0; i < tasksPerPlayer; i += 1) {
      const location = assignedRooms[i];
      const spec = assignedMinigames[i];
      if (!spec) {
        continue;
      }
      tasksToInsert.push({
        room_id: freshRoom.id,
        player_id: player.id,
        location,
        minigame: spec.id,
        title: spec.title,
        completed: false,
        is_fake: isFake,
      });
    }
  }

  if (tasksToInsert.length === 0) {
    const errMsg = 'Nessuna task generata per i giocatori della stanza';
    console.error('[AmongOlo:startMatch]', errMsg, {
      roomId: freshRoom.id,
      playerCount: players.length,
      tasksPerPlayer,
      availableRooms,
    });
    throw new Error(errMsg);
  }

  const { data: insertedTasks, error: tasksError } = await client
    .from('tasks')
    .insert(tasksToInsert)
    .select('*');

  if (tasksError) {
    console.error('[AmongOlo:startMatch] Errore insert tasks:', tasksError, {
      sampleRow: tasksToInsert[0],
      count: tasksToInsert.length,
    });
    throw new Error(`Errore generazione task: ${tasksError.message}`);
  }

  if (!insertedTasks || insertedTasks.length === 0) {
    const errMsg = 'Inserimento task completato senza righe restituite dal DB';
    console.error('[AmongOlo:startMatch]', errMsg, {
      roomId: freshRoom.id,
      expectedCount: tasksToInsert.length,
    });
    throw new Error(errMsg);
  }

  const { data: updatedRoomData, error: roomError } = await client
    .from('rooms')
    .update({
      status: 'REVEAL',
      settings: effectiveSettings,
      round_started_at: new Date().toISOString(),
      winner: null,
      win_reason: null,
      meeting_count: 0,
      meeting_reason: null,
      meeting_ends_at: null,
      sabotage_ends_at: null,
      sabotage_defusers: [],
    })
    .eq('id', freshRoom.id)
    .select('*')
    .single();

  if (roomError || !updatedRoomData) {
    console.error('[AmongOlo:startMatch] Errore update room REVEAL:', roomError);
    throw new Error(
      `Errore avvio fase reveal: ${roomError?.message ?? 'Risposta vuota'}`,
    );
  }

  const updatedPlayers = await fetchPlayersByRoomId(freshRoom.id);
  const sortedTasks = (insertedTasks as Task[]).sort((a, b) =>
    a.id.localeCompare(b.id),
  );

  return {
    room: normalizeRoom(updatedRoomData as Room),
    players: updatedPlayers,
    tasks: sortedTasks,
    votes: [],
  };
}

export async function beginPlayingRound(roomId: string): Promise<Room> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('rooms')
    .update({
      status: 'PLAYING',
      round_started_at: new Date().toISOString(),
    })
    .eq('id', roomId)
    .select('*')
    .single();

  if (error || !data) {
    console.error('[AmongOlo:beginPlayingRound] Errore Supabase:', error);
    throw new Error(
      `Errore avvio round: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  return normalizeRoom(data as Room);
}

export async function resetRoomToLobby(roomId: string): Promise<RoomSnapshot> {
  const client = requireSupabase();

  const [delTasksRes, delVotesRes] = await Promise.all([
    client.from('tasks').delete().eq('room_id', roomId),
    client.from('votes').delete().eq('room_id', roomId),
  ]);

  if (delTasksRes.error) {
    console.error('[AmongOlo:resetRoomToLobby] Errore pulizia task:', delTasksRes.error);
    throw new Error(`Errore pulizia task: ${delTasksRes.error.message}`);
  }
  if (delVotesRes.error) {
    console.error('[AmongOlo:resetRoomToLobby] Errore pulizia voti:', delVotesRes.error);
    throw new Error(`Errore pulizia voti: ${delVotesRes.error.message}`);
  }

  const { error: resetPlayersError } = await client
    .from('players')
    .update({
      role: 'CREW',
      status: 'ALIVE',
      emergency_used: false,
      last_kill_at: null,
    })
    .eq('room_id', roomId);

  if (resetPlayersError) {
    console.error('[AmongOlo:resetRoomToLobby] Errore reset giocatori:', resetPlayersError);
    throw new Error(`Errore reset giocatori: ${resetPlayersError.message}`);
  }

  const { data: roomData, error: roomError } = await client
    .from('rooms')
    .update({
      status: 'LOBBY',
      round_started_at: null,
      winner: null,
      win_reason: null,
      meeting_count: 0,
      meeting_reason: null,
      meeting_ends_at: null,
      sabotage_ends_at: null,
      sabotage_defusers: [],
    })
    .eq('id', roomId)
    .select('*')
    .single();

  if (roomError || !roomData) {
    console.error('[AmongOlo:resetRoomToLobby] Errore update room LOBBY:', roomError);
    throw new Error(
      `Errore ritorno alla lobby: ${roomError?.message ?? 'Risposta vuota'}`,
    );
  }

  const players = await fetchPlayersByRoomId(roomId);
  return {
    room: normalizeRoom(roomData as Room),
    players,
    tasks: [],
    votes: [],
  };
}

export async function checkAndApplyVictory(roomId: string): Promise<Room | null> {
  const client = requireSupabase();
  const { data: roomData, error: roomError } = await client
    .from('rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();

  if (roomError || !roomData) {
    return null;
  }

  const room = normalizeRoom(roomData as Room);
  if (room.status !== 'PLAYING' && room.status !== 'VOTING') {
    return null;
  }

  const [players, tasks] = await Promise.all([
    fetchPlayersByRoomId(roomId),
    fetchTasksByRoomId(roomId),
  ]);

  const result = evaluateVictory(players, tasks);
  if (!result) {
    return null;
  }

  const { data: endedData, error: endedError } = await client
    .from('rooms')
    .update({
      status: 'ENDED',
      winner: result.winner,
      win_reason: result.reason,
      sabotage_ends_at: null,
      sabotage_defusers: [],
    })
    .eq('id', roomId)
    .in('status', ['PLAYING', 'VOTING'])
    .select('*')
    .maybeSingle();

  if (endedError) {
    console.error('[AmongOlo:checkAndApplyVictory] Errore Supabase:', endedError);
    return null;
  }

  return endedData ? normalizeRoom(endedData as Room) : null;
}

export async function completeTask(
  taskId: string,
  roomId: string,
): Promise<Task> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tasks')
    .update({ completed: true })
    .eq('id', taskId)
    .eq('room_id', roomId)
    .select('*')
    .single();

  if (error || !data) {
    console.error('[AmongOlo:completeTask] Errore Supabase:', error);
    throw new Error(
      `Errore completamento task: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  const updated = data as Task;
  if (!updated.is_fake) {
    void checkAndApplyVictory(roomId);
  }

  return updated;
}

export async function markPlayerAsBody(
  roomId: string,
  playerId: string,
): Promise<Player> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('players')
    .update({ status: 'BODY' })
    .eq('id', playerId)
    .eq('room_id', roomId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      `Errore aggiornamento stato giocatore: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  void checkAndApplyVictory(roomId);
  return data as Player;
}

export async function recordImpostorKill(
  roomId: string,
  playerId: string,
): Promise<Player> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('players')
    .update({ last_kill_at: new Date().toISOString() })
    .eq('id', playerId)
    .eq('room_id', roomId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      `Errore registrazione kill: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  return data as Player;
}

export async function startSabotage(roomId: string): Promise<Room> {
  const client = requireSupabase();
  const endsAt = new Date(Date.now() + SABOTAGE_DURATION_SECONDS * 1000).toISOString();

  const { data, error } = await client
    .from('rooms')
    .update({
      sabotage_ends_at: endsAt,
      sabotage_defusers: [],
    })
    .eq('id', roomId)
    .eq('status', 'PLAYING')
    .is('sabotage_ends_at', null)
    .select('*')
    .single();

  if (error || !data) {
    console.error('[AmongOlo:startSabotage] Errore Supabase:', error);
    throw new Error(
      `Errore avvio sabotaggio: ${error?.message ?? 'Sabotaggio già attivo o round terminato'}`,
    );
  }

  return normalizeRoom(data as Room);
}

export async function toggleSabotageDefuser(
  roomId: string,
  playerId: string,
): Promise<Room> {
  const client = requireSupabase();

  const [{ data: roomData, error: roomError }, players] = await Promise.all([
    client.from('rooms').select('*').eq('id', roomId).single(),
    fetchPlayersByRoomId(roomId),
  ]);

  if (roomError || !roomData) {
    console.error('[AmongOlo:toggleSabotageDefuser] Errore lettura stanza:', roomError);
    throw new Error(
      `Errore lettura sabotaggio: ${roomError?.message ?? 'Stanza non trovata'}`,
    );
  }

  const freshRoom = normalizeRoom(roomData as Room);
  if (!freshRoom.sabotage_ends_at || freshRoom.status !== 'PLAYING') {
    return freshRoom;
  }

  const aliveCrewIds = new Set(
    players
      .filter((p) => p.role === 'CREW' && p.status === 'ALIVE')
      .map((p) => p.id),
  );

  const currentValid = freshRoom.sabotage_defusers.filter((id) =>
    aliveCrewIds.has(id),
  );
  const alreadyIn = currentValid.includes(playerId);
  const nextDefusers = alreadyIn
    ? currentValid.filter((id) => id !== playerId)
    : aliveCrewIds.has(playerId)
      ? [...currentValid, playerId]
      : currentValid;

  const isDefused = nextDefusers.length >= 2;
  const updatePayload = isDefused
    ? { sabotage_ends_at: null, sabotage_defusers: [] }
    : { sabotage_defusers: nextDefusers };

  const { data: updatedData, error: updateError } = await client
    .from('rooms')
    .update(updatePayload)
    .eq('id', roomId)
    .eq('status', 'PLAYING')
    .select('*')
    .maybeSingle();

  if (updateError) {
    console.error('[AmongOlo:toggleSabotageDefuser] Errore update:', updateError);
    throw new Error(`Errore disinnesco sabotaggio: ${updateError.message}`);
  }

  return updatedData ? normalizeRoom(updatedData as Room) : freshRoom;
}

export async function endMatchBySabotage(roomId: string): Promise<Room | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('rooms')
    .update({
      status: 'ENDED',
      winner: 'IMPOSTORS',
      win_reason: 'Sabotaggio riuscito',
      sabotage_ends_at: null,
      sabotage_defusers: [],
    })
    .eq('id', roomId)
    .eq('status', 'PLAYING')
    .not('sabotage_ends_at', 'is', null)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('[AmongOlo:endMatchBySabotage] Errore Supabase:', error);
    return null;
  }

  return data ? normalizeRoom(data as Room) : null;
}

export async function callMeeting(params: {
  roomId: string;
  reason: string;
  isEmergency: boolean;
  callerPlayerId?: string;
}): Promise<RoomSnapshot | null> {
  const client = requireSupabase();
  const { data: roomData, error: roomError } = await client
    .from('rooms')
    .select('*')
    .eq('id', params.roomId)
    .single();

  if (roomError || !roomData) {
    console.error('[AmongOlo:callMeeting] Errore lettura stanza:', roomError);
    throw new Error(
      `Errore lettura stanza: ${roomError?.message ?? 'Risposta vuota'}`,
    );
  }

  const freshRoom = normalizeRoom(roomData as Room);
  if (freshRoom.status !== 'PLAYING') {
    return null;
  }

  const safeSettings = normalizeRoomSettings(freshRoom.settings);
  const meetingDurationMs = Math.max(30, safeSettings.meetingTime) * 1000;
  const meetingEndsAt = new Date(Date.now() + meetingDurationMs).toISOString();
  const nextMeetingCount = freshRoom.meeting_count + 1;

  // Guard update on status='PLAYING' so two simultaneous calls don't double-increment meeting_count
  const { data: updatedRoomData, error: updateRoomError } = await client
    .from('rooms')
    .update({
      status: 'MEETING',
      meeting_count: nextMeetingCount,
      meeting_reason: params.reason,
      meeting_ends_at: meetingEndsAt,
      sabotage_ends_at: null,
      sabotage_defusers: [],
    })
    .eq('id', params.roomId)
    .eq('status', 'PLAYING')
    .select('*')
    .maybeSingle();

  if (updateRoomError) {
    console.error('[AmongOlo:callMeeting] Errore avvio riunione:', updateRoomError);
    throw new Error(`Errore avvio riunione: ${updateRoomError.message}`);
  }

  if (!updatedRoomData) {
    return null;
  }

  const { error: bodyToGhostError } = await client
    .from('players')
    .update({ status: 'GHOST' })
    .eq('room_id', params.roomId)
    .eq('status', 'BODY');

  if (bodyToGhostError) {
    console.error('[AmongOlo:callMeeting] Errore BODY->GHOST:', bodyToGhostError);
  }

  if (params.isEmergency && params.callerPlayerId) {
    const { error: emergencyFlagError } = await client
      .from('players')
      .update({ emergency_used: true })
      .eq('id', params.callerPlayerId)
      .eq('room_id', params.roomId);

    if (emergencyFlagError) {
      console.error(
        '[AmongOlo:callMeeting] Errore emergency_used:',
        emergencyFlagError,
      );
    }
  }

  const [players, tasks, votes] = await Promise.all([
    fetchPlayersByRoomId(params.roomId),
    fetchTasksByRoomId(params.roomId),
    fetchVotesByRoomId(params.roomId),
  ]);

  return {
    room: normalizeRoom(updatedRoomData as Room),
    players,
    tasks,
    votes,
  };
}

export async function castVote(
  roomId: string,
  meetingCount: number,
  voterId: string,
  targetId: string | null,
): Promise<Vote> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('votes')
    .upsert(
      {
        room_id: roomId,
        meeting_count: meetingCount,
        voter_id: voterId,
        target_id: targetId,
      },
      { onConflict: 'room_id,meeting_count,voter_id' },
    )
    .select('*')
    .single();

  if (error || !data) {
    console.error('[AmongOlo:castVote] Errore Supabase:', error);
    throw new Error(
      `Errore invio voto: ${error?.message ?? 'Risposta vuota'}`,
    );
  }

  return data as Vote;
}

export async function resolveMeetingVotes(
  roomId: string,
  expectedMeetingCount: number,
): Promise<Room | null> {
  const client = requireSupabase();
  const [{ data: roomData, error: roomError }, players, votes] =
    await Promise.all([
      client.from('rooms').select('*').eq('id', roomId).single(),
      fetchPlayersByRoomId(roomId),
      fetchVotesByRoomId(roomId),
    ]);

  if (roomError || !roomData) {
    console.error('[AmongOlo:resolveMeetingVotes] Errore lettura stanza:', roomError);
    return null;
  }

  const freshRoom = normalizeRoom(roomData as Room);
  if (
    freshRoom.status !== 'MEETING' ||
    freshRoom.meeting_count !== expectedMeetingCount
  ) {
    return null;
  }

  const tally = tallyMeetingVotes(votes, players, expectedMeetingCount);
  const resultEndsAt = new Date(
    Date.now() + MEETING_RESULT_DURATION_SECONDS * 1000,
  ).toISOString();

  // Transition room first with strict guard against duplicate tallying
  const { data: updatedRoomData, error: updateRoomError } = await client
    .from('rooms')
    .update({
      status: 'VOTING',
      meeting_reason: tally.outcomeText,
      meeting_ends_at: resultEndsAt,
    })
    .eq('id', roomId)
    .eq('status', 'MEETING')
    .eq('meeting_count', expectedMeetingCount)
    .select('*')
    .maybeSingle();

  if (updateRoomError) {
    console.error('[AmongOlo:resolveMeetingVotes] Errore update room:', updateRoomError);
    return null;
  }

  if (!updatedRoomData) {
    return null;
  }

  if (tally.ejectedPlayer) {
    const { error: ejectError } = await client
      .from('players')
      .update({ status: 'GHOST' })
      .eq('id', tally.ejectedPlayer.id)
      .eq('room_id', roomId);

    if (ejectError) {
      console.error('[AmongOlo:resolveMeetingVotes] Errore espulsione:', ejectError);
    }
  }

  return normalizeRoom(updatedRoomData as Room);
}

export async function finishMeetingResult(roomId: string): Promise<Room | null> {
  const client = requireSupabase();
  const [{ data: roomData, error: roomError }, players, tasks] =
    await Promise.all([
      client.from('rooms').select('*').eq('id', roomId).single(),
      fetchPlayersByRoomId(roomId),
      fetchTasksByRoomId(roomId),
    ]);

  if (roomError || !roomData) {
    console.error('[AmongOlo:finishMeetingResult] Errore lettura stanza:', roomError);
    return null;
  }

  const freshRoom = normalizeRoom(roomData as Room);
  if (freshRoom.status !== 'VOTING') {
    return null;
  }

  const victory = evaluateVictory(players, tasks);
  const updatePayload = victory
    ? {
        status: 'ENDED' as const,
        winner: victory.winner,
        win_reason: victory.reason,
        sabotage_ends_at: null,
        sabotage_defusers: [],
      }
    : {
        status: 'PLAYING' as const,
        round_started_at: new Date().toISOString(),
        meeting_reason: null,
        meeting_ends_at: null,
        sabotage_ends_at: null,
        sabotage_defusers: [],
      };

  const { data: updatedData, error: updateError } = await client
    .from('rooms')
    .update(updatePayload)
    .eq('id', roomId)
    .eq('status', 'VOTING')
    .select('*')
    .maybeSingle();

  if (updateError) {
    console.error('[AmongOlo:finishMeetingResult] Errore update room:', updateError);
    return null;
  }

  return updatedData ? normalizeRoom(updatedData as Room) : null;
}

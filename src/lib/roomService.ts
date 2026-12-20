import { requireSupabase } from '@/lib/supabase';
import {
  DEFAULT_ROOM_SETTINGS,
  normalizeRoomSettings,
  type Player,
  type Room,
  type RoomSettings,
  type RoomStatus,
} from '@/types';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_CREATE_ATTEMPTS = 5;

export interface RoomSnapshot {
  room: Room;
  players: Player[];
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

export async function fetchRoomSnapshot(code: string): Promise<RoomSnapshot | null> {
  const room = await fetchRoomByCode(code);
  if (!room) {
    return null;
  }

  const players = await fetchPlayersByRoomId(room.id);
  return { room, players };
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
    // Cleanup room if host creation failed
    await client.from('rooms').delete().eq('id', createdRoom.id);
    throw new Error(`Errore registrazione host: ${playerError.message}`);
  }

  const players = await fetchPlayersByRoomId(createdRoom.id);
  return { room: createdRoom, players };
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

  const { room, players } = snapshot;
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
      return { room, players: updatedPlayers };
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
  return { room, players: updatedPlayers };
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

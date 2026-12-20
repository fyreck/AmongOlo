import type { SessionMode, StoredSession } from '@/types';

const PLAYER_ID_KEY = 'blackout_player_id';
const ROOM_CODE_KEY = 'blackout_room_code';
const NICKNAME_KEY = 'blackout_nickname';
const SESSION_MODE_KEY = 'blackout_session_mode';

function generateUuidFallback(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  // Version 4 UUID bits
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return generateUuidFallback();
}

export function getOrCreatePlayerId(): string {
  try {
    const existing = window.localStorage.getItem(PLAYER_ID_KEY)?.trim();
    if (existing) {
      return existing;
    }
    const created = generateUuid();
    window.localStorage.setItem(PLAYER_ID_KEY, created);
    return created;
  } catch {
    return generateUuid();
  }
}

export function getStoredSession(): StoredSession {
  const playerId = getOrCreatePlayerId();
  try {
    const rawRoomCode = window.localStorage.getItem(ROOM_CODE_KEY)?.trim() ?? '';
    const rawNickname = window.localStorage.getItem(NICKNAME_KEY) ?? '';
    const rawMode = window.localStorage.getItem(SESSION_MODE_KEY);
    const mode: SessionMode = rawMode === 'HUB' ? 'HUB' : 'PLAYER';

    return {
      playerId,
      roomCode: rawRoomCode ? rawRoomCode.toUpperCase() : null,
      nickname: rawNickname,
      mode,
    };
  } catch {
    return {
      playerId,
      roomCode: null,
      nickname: '',
      mode: 'PLAYER',
    };
  }
}

export function saveRoomSession(params: {
  roomCode: string;
  nickname?: string;
  mode: SessionMode;
}): void {
  try {
    window.localStorage.setItem(ROOM_CODE_KEY, params.roomCode.trim().toUpperCase());
    window.localStorage.setItem(SESSION_MODE_KEY, params.mode);
    if (typeof params.nickname === 'string') {
      window.localStorage.setItem(NICKNAME_KEY, params.nickname.trim());
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function saveNickname(nickname: string): void {
  try {
    window.localStorage.setItem(NICKNAME_KEY, nickname.trim());
  } catch {
    // Ignore storage errors
  }
}

export function clearRoomSession(): void {
  try {
    window.localStorage.removeItem(ROOM_CODE_KEY);
    window.localStorage.removeItem(SESSION_MODE_KEY);
  } catch {
    // Ignore storage errors
  }
}

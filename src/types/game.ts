export type RoomStatus =
  | 'LOBBY'
  | 'REVEAL'
  | 'PLAYING'
  | 'MEETING'
  | 'VOTING'
  | 'ENDED';

export type PlayerRole = 'CREW' | 'IMPOSTOR';

export type PlayerStatus = 'ALIVE' | 'BODY' | 'GHOST';

export type SessionMode = 'PLAYER' | 'HUB';

export type TaskMinigame = 'WIRES' | 'TIMING' | 'SEQUENCE' | 'HOLD';

export const TASK_MINIGAME_CATALOG: ReadonlyArray<{
  minigame: TaskMinigame;
  title: string;
}> = [
  { minigame: 'WIRES', title: 'Ricollega i cavi' },
  { minigame: 'TIMING', title: 'Calibra sensore' },
  { minigame: 'SEQUENCE', title: 'Inserisci codice' },
  { minigame: 'HOLD', title: 'Stabilizza sistema' },
];

export interface Task {
  id: string;
  room_id: string;
  player_id: string;
  location: string;
  minigame: TaskMinigame;
  title: string;
  completed: boolean;
  is_fake: boolean;
}

export const REVEAL_DURATION_SECONDS = 8;
export const SABOTAGE_DURATION_SECONDS = 45;
export const ROUND_GRACE_SECONDS = 30;
export const MEETING_RESULT_DURATION_SECONDS = 6;

export interface Vote {
  id: string;
  room_id: string;
  meeting_count: number;
  voter_id: string;
  target_id: string | null;
}

export interface RoomSettings {
  impostors: number;
  cooldown: number;
  rooms: string[];
  tasksPerPlayer: number;
  meetingTime: number;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  impostors: 2,
  cooldown: 45,
  rooms: ['Cucina', 'Garage', 'Bagno', 'Salotto', 'Cantina'],
  tasksPerPlayer: 4,
  meetingTime: 120,
};

export interface Room {
  id: string;
  code: string;
  status: RoomStatus;
  host_id: string;
  settings: RoomSettings;
  meeting_count: number;
  meeting_reason: string | null;
  meeting_ends_at: string | null;
  sabotage_ends_at: string | null;
  sabotage_defusers: string[];
  winner: 'CREW' | 'IMPOSTORS' | null;
  win_reason: string | null;
  round_started_at: string | null;
  created_at: string;
}

export interface Player {
  id: string;
  room_id: string;
  name: string;
  role: PlayerRole;
  status: PlayerStatus;
  is_host: boolean;
  emergency_used: boolean;
  last_kill_at: string | null;
  created_at: string;
}

export interface StoredSession {
  playerId: string;
  roomCode: string | null;
  nickname: string;
  mode: SessionMode;
}

export const MIN_IMPOSTORS = 1;
export const MAX_IMPOSTORS = 3;
export const MIN_COOLDOWN = 15;
export const MAX_COOLDOWN = 90;
export const COOLDOWN_STEP = 5;
export const MIN_PLAYERS_TO_START = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeRoomSettings(
  raw: Partial<RoomSettings> | null | undefined,
): RoomSettings {
  const impostorsValue =
    typeof raw?.impostors === 'number' && Number.isFinite(raw.impostors)
      ? Math.round(raw.impostors)
      : DEFAULT_ROOM_SETTINGS.impostors;

  const cooldownValue =
    typeof raw?.cooldown === 'number' && Number.isFinite(raw.cooldown)
      ? Math.round(raw.cooldown)
      : DEFAULT_ROOM_SETTINGS.cooldown;

  const roomsValue = Array.isArray(raw?.rooms)
    ? raw.rooms
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    : [];

  const tasksPerPlayer =
    typeof raw?.tasksPerPlayer === 'number' &&
    Number.isFinite(raw.tasksPerPlayer) &&
    raw.tasksPerPlayer >= 1
      ? Math.round(raw.tasksPerPlayer)
      : DEFAULT_ROOM_SETTINGS.tasksPerPlayer;

  const meetingTime =
    typeof raw?.meetingTime === 'number' && Number.isFinite(raw.meetingTime)
      ? raw.meetingTime
      : DEFAULT_ROOM_SETTINGS.meetingTime;

  return {
    impostors: clamp(impostorsValue, MIN_IMPOSTORS, MAX_IMPOSTORS),
    cooldown: clamp(cooldownValue, MIN_COOLDOWN, MAX_COOLDOWN),
    rooms: roomsValue.length > 0 ? roomsValue : [...DEFAULT_ROOM_SETTINGS.rooms],
    tasksPerPlayer,
    meetingTime,
  };
}

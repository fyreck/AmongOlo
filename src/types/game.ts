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

export type TaskMinigame = string;

export interface Task {
  id: string;
  room_id: string;
  player_id: string;
  location: string;
  second_location: string | null;
  current_step: number;
  total_steps: number;
  minigame: TaskMinigame;
  title: string;
  completed: boolean;
  is_fake: boolean;
}

export const REVEAL_DURATION_SECONDS = 8;
export const SABOTAGE_DURATION_SECONDS = 45;
export const SABOTAGE_REQUIRED_PHONE_DEFUSERS = 2;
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
  sabotageCooldown: number;
  sabotageDuration: number;
  emergencyCooldown: number;
  disabledMinigames: string[];
  rooms: string[];
  tasksPerPlayer: number;
  meetingTime: number;
  postItEnabled: boolean;
  roomCodes: Record<string, string>;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  impostors: 1,
  cooldown: 45,
  sabotageCooldown: 30,
  sabotageDuration: 45,
  emergencyCooldown: 30,
  disabledMinigames: [],
  rooms: ['Cucina', 'Garage', 'Bagno', 'Salotto', 'Cantina'],
  tasksPerPlayer: 4,
  meetingTime: 120,
  postItEnabled: false,
  roomCodes: {},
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
  sabotage_hub_defused: boolean;
  last_sabotage_ended_at: string | null;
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
  roomCode: string | null;
  nickname: string;
  mode: SessionMode;
}

export const MIN_IMPOSTORS = 1;
export const MAX_IMPOSTORS = 3;
export const MIN_COOLDOWN = 0;
export const COOLDOWN_STEP = 5;
export const MIN_SABOTAGE_COOLDOWN = 0;
export const SABOTAGE_COOLDOWN_STEP = 5;
export const MIN_SABOTAGE_DURATION = 1;
export const SABOTAGE_DURATION_STEP = 5;
export const MIN_EMERGENCY_COOLDOWN = 0;
export const EMERGENCY_COOLDOWN_STEP = 5;
export const MIN_MEETING_TIME = 5;
export const MEETING_TIME_STEP = 10;
export const MIN_TASKS_PER_PLAYER = 2;
export const MAX_TASKS_PER_PLAYER = 8;
export const MIN_PLAYERS_TO_START = 3;

const FOUR_DIGIT_CODE_REGEX = /^\d{4}$/;

export function generateFourDigitCode(): string {
  let value: number;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    value = 1000 + (arr[0] % 9000);
  } else {
    value = 1000 + Math.floor(Math.random() * 9000);
  }
  return String(value);
}

export function ensureRoomCodes(
  rooms: readonly string[],
  existing?: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  const used = new Set<string>();

  for (const roomName of rooms) {
    const candidate = existing?.[roomName]?.trim();
    if (candidate && FOUR_DIGIT_CODE_REGEX.test(candidate) && !used.has(candidate)) {
      result[roomName] = candidate;
      used.add(candidate);
    }
  }

  for (const roomName of rooms) {
    if (result[roomName]) {
      continue;
    }
    let next = generateFourDigitCode();
    let guard = 0;
    while (used.has(next) && guard < 100) {
      next = generateFourDigitCode();
      guard += 1;
    }
    result[roomName] = next;
    used.add(next);
  }

  return result;
}

export function getMaxImpostorsForPlayers(playerCount: number): number {
  return Math.max(
    MIN_IMPOSTORS,
    Math.min(MAX_IMPOSTORS, Math.floor((playerCount - 1) / 2)),
  );
}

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

  const sabotageCooldownValue =
    typeof raw?.sabotageCooldown === 'number' && Number.isFinite(raw.sabotageCooldown)
      ? Math.round(raw.sabotageCooldown)
      : DEFAULT_ROOM_SETTINGS.sabotageCooldown;

  const sabotageDurationValue =
    typeof raw?.sabotageDuration === 'number' && Number.isFinite(raw.sabotageDuration)
      ? Math.round(raw.sabotageDuration)
      : DEFAULT_ROOM_SETTINGS.sabotageDuration;

  const emergencyCooldownValue =
    typeof raw?.emergencyCooldown === 'number' && Number.isFinite(raw.emergencyCooldown)
      ? Math.round(raw.emergencyCooldown)
      : DEFAULT_ROOM_SETTINGS.emergencyCooldown;

  const disabledMinigames: string[] = [];
  if (Array.isArray(raw?.disabledMinigames)) {
    const seen = new Set<string>();
    for (const item of raw.disabledMinigames) {
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          disabledMinigames.push(trimmed);
        }
      }
    }
  }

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
      ? clamp(Math.round(raw.tasksPerPlayer), 1, MAX_TASKS_PER_PLAYER)
      : DEFAULT_ROOM_SETTINGS.tasksPerPlayer;

  const meetingTime =
    typeof raw?.meetingTime === 'number' && Number.isFinite(raw.meetingTime)
      ? Math.max(MIN_MEETING_TIME, Math.round(raw.meetingTime))
      : DEFAULT_ROOM_SETTINGS.meetingTime;

  const postItEnabled = Boolean(raw?.postItEnabled);

  const roomCodes: Record<string, string> = {};
  if (raw?.roomCodes && typeof raw.roomCodes === 'object') {
    for (const [key, value] of Object.entries(raw.roomCodes)) {
      if (typeof key === 'string' && typeof value === 'string') {
        const trimmed = value.trim();
        if (FOUR_DIGIT_CODE_REGEX.test(trimmed)) {
          roomCodes[key] = trimmed;
        }
      }
    }
  }

  return {
    impostors: clamp(impostorsValue, MIN_IMPOSTORS, MAX_IMPOSTORS),
    cooldown: Math.max(MIN_COOLDOWN, cooldownValue),
    sabotageCooldown: Math.max(MIN_SABOTAGE_COOLDOWN, sabotageCooldownValue),
    sabotageDuration: Math.max(MIN_SABOTAGE_DURATION, sabotageDurationValue),
    emergencyCooldown: Math.max(MIN_EMERGENCY_COOLDOWN, emergencyCooldownValue),
    disabledMinigames,
    rooms: roomsValue.length > 0 ? roomsValue : [...DEFAULT_ROOM_SETTINGS.rooms],
    tasksPerPlayer,
    meetingTime,
    postItEnabled,
    roomCodes,
  };
}

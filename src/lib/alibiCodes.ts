import type { Player, PlayerStatus } from '@/types';

export interface AlibiEntry {
  playerId: string;
  name: string;
  status: PlayerStatus;
  code: string;
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeRoomAlibiCodes(
  roomId: string,
  roundSeed: string | null | undefined,
  players: readonly Player[],
): AlibiEntry[] {
  const seed = roundSeed ?? 'round-0';
  const sorted = [...players].sort((a, b) => a.id.localeCompare(b.id));
  const used = new Set<string>();

  return sorted.map((player) => {
    const baseOffset = fnv1a32(`${roomId}:${seed}:${player.id}`) % 9000;
    let offset = baseOffset;
    let code = String(1000 + offset);
    let guard = 0;

    while (used.has(code) && guard < 9000) {
      offset = (offset + 1) % 9000;
      code = String(1000 + offset);
      guard += 1;
    }

    used.add(code);

    return {
      playerId: player.id,
      name: player.name,
      status: player.status,
      code,
    };
  });
}

export function getOwnAlibiCode(
  entries: readonly AlibiEntry[],
  playerId: string,
): string | null {
  return entries.find((entry) => entry.playerId === playerId)?.code ?? null;
}

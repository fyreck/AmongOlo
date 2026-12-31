import type { Player, PlayerRole, PlayerStatus } from '@/types';

export interface AlibiEntry {
  playerId: string;
  name: string;
  role: PlayerRole;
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
      role: player.role,
      status: player.status,
      code,
    };
  });
}

export function pickAlibiTarget<
  T extends { id: string; role: PlayerRole; status: PlayerStatus },
>(
  taskId: string,
  selfPlayerId: string,
  candidates: readonly T[],
): T | null {
  const eligible = candidates.filter(
    (c) => c.id !== selfPlayerId && c.role === 'CREW' && c.status === 'ALIVE',
  );
  if (eligible.length === 0) {
    return null;
  }
  let best = eligible[0];
  let bestHash = fnv1a32(`${taskId}:${best.id}`);
  for (let i = 1; i < eligible.length; i += 1) {
    const candidate = eligible[i];
    const candidateHash = fnv1a32(`${taskId}:${candidate.id}`);
    if (
      candidateHash < bestHash ||
      (candidateHash === bestHash && candidate.id.localeCompare(best.id) < 0)
    ) {
      best = candidate;
      bestHash = candidateHash;
    }
  }
  return best;
}

export function getOwnAlibiCode(
  entries: readonly AlibiEntry[],
  playerId: string,
): string | null {
  return entries.find((entry) => entry.playerId === playerId)?.code ?? null;
}

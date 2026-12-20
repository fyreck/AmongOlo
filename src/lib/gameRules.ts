import type { Player, Task, Vote } from '@/types';

export interface VictoryEvaluation {
  winner: 'CREW' | 'IMPOSTORS';
  reason: string;
}

export interface VoteTallyResult {
  ejectedPlayer: Player | null;
  outcomeText: string;
  countsByTarget: Record<string, number>;
  skipCount: number;
  totalVotes: number;
}

export function evaluateVictory(
  players: Player[],
  tasks: Task[],
): VictoryEvaluation | null {
  const realTasks = tasks.filter((t) => !t.is_fake);
  if (realTasks.length > 0 && realTasks.every((t) => t.completed)) {
    return {
      winner: 'CREW',
      reason: 'Tutte le missioni completate',
    };
  }

  const aliveImpostors = players.filter(
    (p) => p.role === 'IMPOSTOR' && p.status === 'ALIVE',
  ).length;
  const aliveCrew = players.filter(
    (p) => p.role === 'CREW' && p.status === 'ALIVE',
  ).length;

  if (aliveImpostors === 0 && players.length > 0) {
    return {
      winner: 'CREW',
      reason: 'Tutti gli impostori eliminati',
    };
  }

  if (aliveImpostors >= aliveCrew && aliveImpostors > 0) {
    return {
      winner: 'IMPOSTORS',
      reason: 'Gli impostori hanno raggiunto la parità',
    };
  }

  return null;
}

export function tallyMeetingVotes(
  votes: Vote[],
  players: Player[],
  meetingCount: number,
): VoteTallyResult {
  const alivePlayerIds = new Set(
    players.filter((p) => p.status === 'ALIVE').map((p) => p.id),
  );
  const relevantVotes = votes.filter(
    (v) => v.meeting_count === meetingCount && alivePlayerIds.has(v.voter_id),
  );

  const countsByTarget: Record<string, number> = {};
  let skipCount = 0;

  for (const vote of relevantVotes) {
    if (vote.target_id === null) {
      skipCount += 1;
    } else {
      countsByTarget[vote.target_id] = (countsByTarget[vote.target_id] ?? 0) + 1;
    }
  }

  const totalVotes = relevantVotes.length;
  if (totalVotes === 0) {
    return {
      ejectedPlayer: null,
      outcomeText: 'Nessuno espulso',
      countsByTarget,
      skipCount,
      totalVotes,
    };
  }

  let maxVotes = skipCount;
  for (const count of Object.values(countsByTarget)) {
    if (count > maxVotes) {
      maxVotes = count;
    }
  }

  const topTargets = Object.entries(countsByTarget)
    .filter(([, count]) => count === maxVotes)
    .map(([targetId]) => targetId);
  const skipTiedTop = skipCount === maxVotes;

  if (topTargets.length > 1 || (topTargets.length === 1 && skipTiedTop)) {
    return {
      ejectedPlayer: null,
      outcomeText: 'Nessuno espulso (Pareggio)',
      countsByTarget,
      skipCount,
      totalVotes,
    };
  }

  if (skipTiedTop || topTargets.length === 0) {
    return {
      ejectedPlayer: null,
      outcomeText: 'Nessuno espulso (Skip)',
      countsByTarget,
      skipCount,
      totalVotes,
    };
  }

  const ejectedId = topTargets[0];
  const ejectedPlayer = players.find((p) => p.id === ejectedId) ?? null;

  if (!ejectedPlayer) {
    return {
      ejectedPlayer: null,
      outcomeText: 'Nessuno espulso',
      countsByTarget,
      skipCount,
      totalVotes,
    };
  }

  const roleLabel = ejectedPlayer.role === 'IMPOSTOR' ? 'IMPOSTORE' : 'CIVILE';
  return {
    ejectedPlayer,
    outcomeText: `${ejectedPlayer.name} espulso — era un ${roleLabel}`,
    countsByTarget,
    skipCount,
    totalVotes,
  };
}

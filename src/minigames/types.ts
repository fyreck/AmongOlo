import type { PlayerRole, PlayerStatus } from '@/types';

export type MinigameCategory = 'CLASSIC' | 'PHONE' | 'IRL';

export interface AlibiParticipant {
  id: string;
  name: string;
  role: PlayerRole;
  status: PlayerStatus;
  code: string;
}

export interface MinigameContext {
  taskId: string;
  location: string;
  isFake: boolean;
  playerStatus: PlayerStatus;
  playerId: string;
  postItCode?: string;
  ownAlibiCode?: string;
  alibiParticipants?: AlibiParticipant[];
  isTestMode?: boolean;
}

export interface MinigameProps {
  onComplete: () => void;
  context?: MinigameContext;
}

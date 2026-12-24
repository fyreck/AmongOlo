import type { ComponentType } from 'react';
import { HoldMinigame } from '@/minigames/HoldMinigame';
import { SequenceMinigame } from '@/minigames/SequenceMinigame';
import { TimingMinigame } from '@/minigames/TimingMinigame';
import { WiresMinigame } from '@/minigames/WiresMinigame';
import type { MinigameProps } from '@/minigames/types';

export type { MinigameProps };

export interface MinigameDefinition {
  id: string;
  title: string;
  component: ComponentType<MinigameProps>;
}

export const MINIGAMES: readonly MinigameDefinition[] = [
  { id: 'WIRES', title: 'Ricollega i cavi', component: WiresMinigame },
  { id: 'TIMING', title: 'Calibra sensore', component: TimingMinigame },
  { id: 'SEQUENCE', title: 'Inserisci codice', component: SequenceMinigame },
  { id: 'HOLD', title: 'Stabilizza sistema', component: HoldMinigame },
];

export function getMinigameById(id: string): MinigameDefinition | undefined {
  return MINIGAMES.find((entry) => entry.id === id);
}

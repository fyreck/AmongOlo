import type { ComponentType } from 'react';
import { AlibiMinigame } from '@/minigames/AlibiMinigame';
import { BalanceMinigame } from '@/minigames/BalanceMinigame';
import { BlindTimerMinigame } from '@/minigames/BlindTimerMinigame';
import { CaptchaMinigame } from '@/minigames/CaptchaMinigame';
import { HoldMinigame } from '@/minigames/HoldMinigame';
import { IrlChallengeMinigame } from '@/minigames/IrlChallengeMinigame';
import { MemoryMinigame } from '@/minigames/MemoryMinigame';
import { MultiRoomMinigame } from '@/minigames/MultiRoomMinigame';
import { PipesMinigame } from '@/minigames/PipesMinigame';
import { PostItMinigame } from '@/minigames/PostItMinigame';
import { SequenceMinigame } from '@/minigames/SequenceMinigame';
import { ShakeMinigame } from '@/minigames/ShakeMinigame';
import { SimonMinigame } from '@/minigames/SimonMinigame';
import { SwipeCardMinigame } from '@/minigames/SwipeCardMinigame';
import { TimingMinigame } from '@/minigames/TimingMinigame';
import { WiresMinigame } from '@/minigames/WiresMinigame';
import type { MinigameCategory, MinigameProps } from '@/minigames/types';
import type { RoomSettings } from '@/types';

export type { MinigameCategory, MinigameProps };

export interface MinigameDefinition {
  id: string;
  title: string;
  category: MinigameCategory;
  shortDescription: string;
  requiresPostItCode?: boolean;
  maxPerPlayer?: number;
  isMultiRoom?: boolean;
  component: ComponentType<MinigameProps>;
}

export const MINIGAMES: readonly MinigameDefinition[] = [
  {
    id: 'WIRES',
    title: 'Ricollega i cavi',
    category: 'CLASSIC',
    shortDescription: 'Collega i cinque terminali corrispondenti senza sbagliare.',
    component: WiresMinigame,
  },
  {
    id: 'TIMING',
    title: 'Calibra sensore',
    category: 'CLASSIC',
    shortDescription: 'Ferma il cursore dentro la fascia verde per quattro volte di fila.',
    component: TimingMinigame,
  },
  {
    id: 'SEQUENCE',
    title: 'Inserisci codice',
    category: 'CLASSIC',
    shortDescription: 'Tocca in ordine crescente tutti i numeri da 1 a 12.',
    component: SequenceMinigame,
  },
  {
    id: 'HOLD',
    title: 'Stabilizza sistema',
    category: 'CLASSIC',
    shortDescription: 'Mantieni premuto il pulsante centrale per 7.5 secondi continui.',
    component: HoldMinigame,
  },
  {
    id: 'CAPTCHA',
    title: 'Verifica CAPTCHA',
    category: 'CLASSIC',
    shortDescription: 'Supera una sfida anti-bot casuale tra 4 stili diversi.',
    maxPerPlayer: 2,
    component: CaptchaMinigame,
  },
  {
    id: 'PIPES',
    title: 'Collega i tubi',
    category: 'CLASSIC',
    shortDescription: 'Ruota i raccordi di 90° per portare il flusso da IN a OUT.',
    component: PipesMinigame,
  },
  {
    id: 'MEMORY',
    title: 'Abbina i simboli',
    category: 'CLASSIC',
    shortDescription: 'Trova tutte le 6 coppie di simboli uguali nella griglia.',
    component: MemoryMinigame,
  },
  {
    id: 'SWIPE',
    title: 'Striscia il badge',
    category: 'PHONE',
    shortDescription: 'Trascina la tessera nel lettore alla velocità giusta.',
    component: SwipeCardMinigame,
  },
  {
    id: 'BALANCE',
    title: 'Mano ferma',
    category: 'PHONE',
    shortDescription: 'Tieni il puntino dentro il cerchio verde per 5.5 secondi continui.',
    component: BalanceMinigame,
  },
  {
    id: 'SHAKE',
    title: 'Ricarica dinamo',
    category: 'PHONE',
    shortDescription: 'Agita il telefono (o tocca il pulsante) fino al 100%.',
    component: ShakeMinigame,
  },
  {
    id: 'BLIND_TIMER',
    title: 'Timer alla cieca',
    category: 'PHONE',
    shortDescription: 'Conta a mente e ferma il cronometro nascosto vicino a 5.0 secondi.',
    component: BlindTimerMinigame,
  },
  {
    id: 'SIMON',
    title: 'Ripeti il segnale',
    category: 'PHONE',
    shortDescription: 'Memorizza la sequenza di numeri che poi cambiano posizione.',
    component: SimonMinigame,
  },
  {
    id: 'POSTIT',
    title: 'Caccia al post-it',
    category: 'IRL',
    shortDescription: 'Trova il codice a 4 cifre nascosto nella stanza e digitalo.',
    requiresPostItCode: true,
    component: PostItMinigame,
  },
  {
    id: 'ALIBI',
    title: 'Alibi incrociato',
    category: 'IRL',
    shortDescription: 'Inserisci il codice alibi del civile vivo assegnato (cambia se muore).',
    component: AlibiMinigame,
  },
  {
    id: 'IRL_CHALLENGE',
    title: 'Micro-sfida di casa',
    category: 'IRL',
    shortDescription: 'Esegui la piccola azione fisica assegnata alla stanza e conferma.',
    component: IrlChallengeMinigame,
  },
  {
    id: 'MULTI_ROOM',
    title: 'Missione doppia (2 stanze)',
    category: 'IRL',
    shortDescription: 'Completa una missione divisa in 2 step tra due stanze diverse.',
    isMultiRoom: true,
    component: MultiRoomMinigame,
  },
];

export function getMinigameById(id: string): MinigameDefinition | undefined {
  return MINIGAMES.find((entry) => entry.id === id);
}

export function isMinigameEnabled(
  def: MinigameDefinition,
  settings: Pick<RoomSettings, 'postItEnabled' | 'disabledMinigames'>,
): boolean {
  if (def.requiresPostItCode) {
    return settings.postItEnabled && !settings.disabledMinigames.includes(def.id);
  }
  return !settings.disabledMinigames.includes(def.id);
}

export function getEligibleMinigames(
  settings: Pick<RoomSettings, 'postItEnabled' | 'disabledMinigames' | 'rooms' | 'roomCodes'>,
): MinigameDefinition[] {
  const postItRooms = settings.rooms.filter((loc) =>
    /^\d{4}$/.test(settings.roomCodes[loc] ?? ''),
  );
  const canUsePostIt = settings.postItEnabled && postItRooms.length > 0;
  return MINIGAMES.filter((entry) => {
    if (settings.disabledMinigames.includes(entry.id)) {
      return false;
    }
    if (entry.requiresPostItCode) {
      return canUsePostIt;
    }
    return true;
  });
}

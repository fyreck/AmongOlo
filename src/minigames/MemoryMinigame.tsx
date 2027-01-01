import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Flame,
  KeyRound,
  Radio,
  Shield,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

interface MemorySymbol {
  pairId: string;
  label: string;
  icon: LucideIcon;
}

const SYMBOLS: readonly MemorySymbol[] = [
  { pairId: 'KEY', label: 'Chiave', icon: KeyRound },
  { pairId: 'FLAME', label: 'Fiamma', icon: Flame },
  { pairId: 'SHIELD', label: 'Scudo', icon: Shield },
  { pairId: 'ZAP', label: 'Fulmine', icon: Zap },
  { pairId: 'RADIO', label: 'Radio', icon: Radio },
  { pairId: 'ANCHOR', label: 'Ancora', icon: Anchor },
];

interface MemoryCard extends MemorySymbol {
  uid: number;
}

function createDeck(): MemoryCard[] {
  const doubled: MemoryCard[] = [];
  let uid = 0;
  for (const symbol of SYMBOLS) {
    doubled.push({ ...symbol, uid: uid++ });
    doubled.push({ ...symbol, uid: uid++ });
  }
  for (let i = doubled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = doubled[i];
    doubled[i] = doubled[j];
    doubled[j] = tmp;
  }
  return doubled;
}

export function MemoryMinigame({ onComplete }: MinigameProps) {
  const [deck] = useState<MemoryCard[]>(createDeck);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [mismatchIndices, setMismatchIndices] = useState<number[]>([]);
  const [attempts, setAttempts] = useState(0);

  const completedRef = useRef(false);
  const lockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (lockTimerRef.current !== null) {
        window.clearTimeout(lockTimerRef.current);
      }
    };
  }, []);

  const isLocked = mismatchIndices.length > 0;

  const handleCardPress = (index: number) => {
    if (completedRef.current || isLocked) {
      return;
    }
    const card = deck[index];
    if (
      !card ||
      matchedPairs.includes(card.pairId) ||
      flippedIndices.includes(index)
    ) {
      return;
    }

    haptics.tap();
    const nextFlipped = [...flippedIndices, index];
    setFlippedIndices(nextFlipped);

    if (nextFlipped.length < 2) {
      return;
    }

    setAttempts((prev) => prev + 1);
    const firstCard = deck[nextFlipped[0]];
    const secondCard = deck[nextFlipped[1]];

    if (firstCard && secondCard && firstCard.pairId === secondCard.pairId) {
      const nextMatched = [...matchedPairs, firstCard.pairId];
      setMatchedPairs(nextMatched);
      setFlippedIndices([]);

      if (nextMatched.length >= SYMBOLS.length) {
        completedRef.current = true;
        onComplete();
      } else {
        haptics.minigameStep();
      }
      return;
    }

    haptics.minigameError();
    setMismatchIndices(nextFlipped);
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
    }
    lockTimerRef.current = window.setTimeout(() => {
      setMismatchIndices([]);
      setFlippedIndices([]);
      lockTimerRef.current = null;
    }, 650);
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface tabular-nums">
          COPPIE {matchedPairs.length} / {SYMBOLS.length}
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
          TENTATIVI {attempts}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-gutter-sm">
        {deck.map((card, idx) => {
          const Icon = card.icon;
          const isMatched = matchedPairs.includes(card.pairId);
          const isMismatched = mismatchIndices.includes(idx);
          const isRevealed = isMatched || flippedIndices.includes(idx);

          return (
            <button
              key={card.uid}
              type="button"
              disabled={isMatched || isLocked}
              aria-label={
                isRevealed ? `Carta ${card.label}` : `Carta coperta ${idx + 1}`
              }
              onClick={() => handleCardPress(idx)}
              className={`aspect-square min-h-[68px] w-full rounded-md border-2 flex items-center justify-center touch-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                isMatched
                  ? 'bg-success/20 border-success text-success'
                  : isMismatched
                    ? 'bg-surface-container border-primary text-primary'
                    : isRevealed
                      ? 'bg-surface-container border-outline-focus text-on-background'
                      : 'bg-surface hover:bg-surface-container border-outline text-on-surface-variant'
              }`}
            >
              {isRevealed ? (
                <Icon className="w-8 h-8" aria-hidden="true" />
              ) : (
                <span className="font-code text-headline-md" aria-hidden="true">
                  ?
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="font-code text-label-sm uppercase text-on-surface-variant text-center">
        TROVA TUTTE LE 6 COPPIE DI SIMBOLI
      </p>
    </div>
  );
}

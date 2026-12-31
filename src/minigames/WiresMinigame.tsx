import { useEffect, useRef, useState } from 'react';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

interface WireSpec {
  id: 'A' | 'B' | 'C' | 'D' | 'E';
  color: string;
}

const WIRES: readonly WireSpec[] = [
  { id: 'A', color: '#991B1B' },
  { id: 'B', color: '#1E40AF' },
  { id: 'C', color: '#92400E' },
  { id: 'D', color: '#166534' },
  { id: 'E', color: '#581C87' },
];

const ROW_HEIGHT = 56;
const ROW_GAP = 12;
const TOTAL_HEIGHT = ROW_HEIGHT * 5 + ROW_GAP * 4; // 328
const ROW_CENTERS = [28, 96, 164, 232, 300] as const;

function shuffleWires(items: readonly WireSpec[]): WireSpec[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function createShuffledSides(): { left: WireSpec[]; right: WireSpec[] } {
  const left = shuffleWires(WIRES);
  let right = shuffleWires(WIRES);
  let guard = 0;
  while (
    guard < 10 &&
    right.every((wire, idx) => wire.id === left[idx].id)
  ) {
    right = shuffleWires(WIRES);
    guard += 1;
  }
  return { left, right };
}

export function WiresMinigame({ onComplete }: MinigameProps) {
  const [{ left, right }] = useState(createShuffledSides);
  const [selectedLeftId, setSelectedLeftId] = useState<WireSpec['id'] | null>(
    null,
  );
  const [connections, setConnections] = useState<Array<WireSpec['id']>>([]);
  const [errorRightId, setErrorRightId] = useState<WireSpec['id'] | null>(null);

  const completedRef = useRef(false);
  const errorTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, []);

  const handleLeftClick = (id: WireSpec['id']) => {
    if (completedRef.current || connections.includes(id)) {
      return;
    }
    setErrorRightId(null);
    setSelectedLeftId((prev) => (prev === id ? null : id));
  };

  const handleRightClick = (id: WireSpec['id']) => {
    if (completedRef.current || connections.includes(id) || !selectedLeftId) {
      return;
    }

    if (selectedLeftId === id) {
      const next = [...connections, id];
      setConnections(next);
      setSelectedLeftId(null);
      setErrorRightId(null);

      if (next.length === WIRES.length && !completedRef.current) {
        completedRef.current = true;
        onComplete();
      } else {
        haptics.minigameStep();
      }
      return;
    }

    setConnections([]);
    setSelectedLeftId(null);
    setErrorRightId(id);
    haptics.minigameError();
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      setErrorRightId(null);
    }, 600);
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          COLLEGAMENTI
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface tabular-nums">
          {connections.length} / {WIRES.length}
        </span>
      </div>

      <p className="font-body text-body-md text-on-surface-variant text-center">
        Tocca un terminale a sinistra e il corrispondente a destra
      </p>

      <div
        className="w-full grid grid-cols-[80px_1fr_80px] items-stretch"
        style={{ height: `${TOTAL_HEIGHT}px` }}
      >
        <div className="flex flex-col justify-between gap-[12px]">
          {left.map((wire) => {
            const isConnected = connections.includes(wire.id);
            const isSelected = selectedLeftId === wire.id;
            return (
              <button
                key={`L-${wire.id}`}
                type="button"
                disabled={isConnected}
                onClick={() => handleLeftClick(wire.id)}
                aria-label={`Terminale sinistro ${wire.id}`}
                aria-pressed={isSelected}
                style={{ backgroundColor: wire.color }}
                className={`h-[56px] w-full rounded border-2 font-code text-headline-md text-on-primary flex items-center justify-center transition-colors duration-state-change ease-state-change touch-none focus-visible:outline-none ${
                  isSelected
                    ? 'border-on-primary'
                    : isConnected
                      ? 'border-success opacity-80'
                      : 'border-outline'
                }`}
              >
                {wire.id}
              </button>
            );
          })}
        </div>

        <svg
          viewBox={`0 0 100 ${TOTAL_HEIGHT}`}
          preserveAspectRatio="none"
          className="w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {connections.map((wireId) => {
            const leftIdx = left.findIndex((w) => w.id === wireId);
            const rightIdx = right.findIndex((w) => w.id === wireId);
            const spec = WIRES.find((w) => w.id === wireId);
            if (leftIdx < 0 || rightIdx < 0 || !spec) {
              return null;
            }
            const y1 = ROW_CENTERS[leftIdx];
            const y2 = ROW_CENTERS[rightIdx];
            return (
              <path
                key={`wire-${wireId}`}
                d={`M 0 ${y1} C 45 ${y1}, 55 ${y2}, 100 ${y2}`}
                fill="none"
                stroke={spec.color}
                strokeWidth="8"
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        <div className="flex flex-col justify-between gap-[12px]">
          {right.map((wire) => {
            const isConnected = connections.includes(wire.id);
            const isError = errorRightId === wire.id;
            return (
              <button
                key={`R-${wire.id}`}
                type="button"
                disabled={isConnected}
                onClick={() => handleRightClick(wire.id)}
                aria-label={`Terminale destro ${wire.id}`}
                style={{
                  backgroundColor: isError ? '#B91C1C' : wire.color,
                }}
                className={`h-[56px] w-full rounded border-2 font-code text-headline-md text-on-primary flex items-center justify-center transition-colors duration-state-change ease-state-change touch-none focus-visible:outline-none ${
                  isError
                    ? 'border-primary'
                    : isConnected
                      ? 'border-success opacity-80'
                      : selectedLeftId
                        ? 'border-on-surface-variant'
                        : 'border-outline'
                }`}
              >
                {wire.id}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-[24px] text-center">
        {errorRightId && (
          <span className="font-code text-label-sm uppercase text-primary">
            COLLEGAMENTO ERRATO • CIRCUITO RESETTATO
          </span>
        )}
      </div>
    </div>
  );
}

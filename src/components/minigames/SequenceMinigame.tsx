import { useEffect, useRef, useState } from 'react';

interface SequenceMinigameProps {
  onComplete: () => void;
}

const TOTAL_NUMBERS = 9;

function createShuffledNumbers(): number[] {
  const arr = Array.from({ length: TOTAL_NUMBERS }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function SequenceMinigame({ onComplete }: SequenceMinigameProps) {
  const [numbers] = useState<number[]>(createShuffledNumbers);
  const [nextExpected, setNextExpected] = useState(1);
  const [errorFlash, setErrorFlash] = useState(false);

  const completedRef = useRef(false);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const handlePress = (value: number) => {
    if (completedRef.current) {
      return;
    }

    if (value === nextExpected) {
      setErrorFlash(false);
      if (value === TOTAL_NUMBERS) {
        setNextExpected(TOTAL_NUMBERS + 1);
        completedRef.current = true;
        onComplete();
        return;
      }
      setNextExpected(value + 1);
      return;
    }

    setNextExpected(1);
    setErrorFlash(true);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(40);
    }
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setErrorFlash(false);
    }, 300);
  };

  return (
    <div className="w-full max-w-xs mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          PROSSIMO
        </span>
        <span className="font-code text-headline-md text-on-surface tabular-nums">
          {Math.min(nextExpected, TOTAL_NUMBERS)} / {TOTAL_NUMBERS}
        </span>
      </div>

      <div
        className={`grid grid-cols-3 gap-gutter-sm p-gutter-sm rounded-md border transition-colors duration-state-change ease-state-change ${
          errorFlash
            ? 'bg-primary/25 border-primary'
            : 'bg-background border-outline'
        }`}
      >
        {numbers.map((num) => {
          const isDone = num < nextExpected;
          return (
            <button
              key={num}
              type="button"
              disabled={isDone}
              onPointerDown={() => handlePress(num)}
              className={`min-h-[72px] aspect-square rounded border font-code text-display-lg-mobile tabular-nums flex items-center justify-center touch-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                isDone
                  ? 'bg-success border-success text-on-success'
                  : errorFlash
                    ? 'bg-surface-container border-primary text-primary'
                    : 'bg-surface hover:bg-surface-container border-outline text-on-surface'
              }`}
            >
              {num}
            </button>
          );
        })}
      </div>

      <div className="min-h-[24px] text-center">
        {errorFlash ? (
          <span className="font-code text-label-sm uppercase text-primary">
            SEQUENZA ERRATA • RIPARTI DA 1
          </span>
        ) : (
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            TOCCA IN ORDINE DA 1 A 9
          </span>
        )}
      </div>
    </div>
  );
}

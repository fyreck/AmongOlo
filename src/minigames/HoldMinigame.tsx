import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

const HOLD_DURATION_MS = 7500;
const RING_RADIUS = 98;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function HoldMinigame({ onComplete }: MinigameProps) {
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [isDone, setIsDone] = useState(false);

  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const hapticStepRef = useRef(0);

  const resetHold = () => {
    if (completedRef.current) {
      return;
    }
    startRef.current = null;
    hapticStepRef.current = 0;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsHolding(false);
    setProgress(0);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (completedRef.current) {
      return;
    }
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Safe fallback if browser declines pointer capture
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    setIsHolding(true);
    hapticStepRef.current = 0;
    startRef.current = performance.now();
    haptics.holdTick(0);

    const step = (now: number) => {
      if (startRef.current === null || completedRef.current) {
        return;
      }

      const elapsed = now - startRef.current;
      const next = Math.min(1, elapsed / HOLD_DURATION_MS);
      setProgress(next);

      if (next >= 1) {
        completedRef.current = true;
        rafRef.current = null;
        startRef.current = null;
        setIsHolding(false);
        setIsDone(true);
        onComplete();
        return;
      }

      const quarter = Math.min(4, Math.floor(next * 5)) as 0 | 1 | 2 | 3 | 4;
      if (quarter > hapticStepRef.current) {
        hapticStepRef.current = quarter;
        haptics.holdTick(quarter);
      }

      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
  };

  const remainingSec = Math.max(
    0,
    (HOLD_DURATION_MS * (1 - progress)) / 1000,
  ).toFixed(1);
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-gutter-xl select-none">
      <div className="relative w-56 h-56 flex items-center justify-center">
        <svg
          viewBox="0 0 220 220"
          className="w-56 h-56 -rotate-90 pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx="110"
            cy="110"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="8"
            className="text-outline"
          />
          <circle
            cx="110"
            cy="110"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
            className={isDone ? 'text-success' : 'text-primary'}
          />
        </svg>

        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerUp={resetHold}
          onPointerLeave={resetHold}
          onPointerCancel={resetHold}
          onLostPointerCapture={resetHold}
          onContextMenu={(event) => event.preventDefault()}
          className={`absolute inset-6 rounded-full border-2 touch-none select-none flex flex-col items-center justify-center gap-gutter-xs transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
            isDone
              ? 'bg-surface border-success text-success'
              : isHolding
                ? 'bg-surface-container border-primary text-on-background'
                : 'bg-surface border-outline text-on-surface'
          }`}
        >
          <span className="font-display text-display-lg-mobile tabular-nums">
            {remainingSec}s
          </span>
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            {isDone
              ? 'STABILIZZATO'
              : isHolding
                ? 'STABILIZZAZIONE'
                : 'TIENI PREMUTO'}
          </span>
        </button>
      </div>

      <span className="font-code text-label-sm uppercase text-on-surface-variant text-center">
        NON RILASCIARE PER 7.5 SECONDI CONTINUI
      </span>
    </div>
  );
}

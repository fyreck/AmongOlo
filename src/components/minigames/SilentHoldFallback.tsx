import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { haptics } from '@/lib/haptics';

interface SilentHoldFallbackProps {
  durationMs: number;
  label: string;
  holdingLabel?: string;
  doneLabel?: string;
  instruction: string;
  onComplete: () => void;
}

export function SilentHoldFallback({
  durationMs,
  label,
  holdingLabel = 'CONFERMA IN CORSO',
  doneLabel = 'COMPLETATO',
  instruction,
  onComplete,
}: SilentHoldFallbackProps) {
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
      const next = Math.min(1, elapsed / durationMs);
      setProgress(next);

      const quarter = Math.min(4, Math.floor(next * 5)) as 0 | 1 | 2 | 3 | 4;
      if (quarter > hapticStepRef.current) {
        hapticStepRef.current = quarter;
        haptics.holdTick(quarter);
      }

      if (next >= 1) {
        completedRef.current = true;
        rafRef.current = null;
        startRef.current = null;
        setIsHolding(false);
        setIsDone(true);
        onComplete();
        return;
      }

      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
  };

  const remainingSec = Math.max(
    0,
    (durationMs * (1 - progress)) / 1000,
  ).toFixed(1);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-gutter-md select-none">
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerUp={resetHold}
        onPointerLeave={resetHold}
        onPointerCancel={resetHold}
        onLostPointerCapture={resetHold}
        onContextMenu={(event) => event.preventDefault()}
        className={`relative overflow-hidden min-h-[72px] w-full rounded-md border px-gutter-lg py-gutter-md flex flex-col items-center justify-center gap-gutter-xs touch-none select-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
          isDone
            ? 'bg-surface border-success text-success'
            : isHolding
              ? 'bg-surface-container border-primary text-on-background'
              : 'bg-surface hover:bg-surface-container border-outline text-on-surface'
        }`}
      >
        <span className="font-label text-label-lg uppercase">
          {isDone ? doneLabel : isHolding ? holdingLabel : label}
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
          {isDone ? 'OK' : `${remainingSec}s`}
        </span>
        <span
          aria-hidden="true"
          className={`absolute bottom-0 left-0 h-1.5 ${
            isDone ? 'bg-success' : 'bg-primary'
          }`}
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </button>

      <span className="font-code text-label-sm uppercase text-on-surface-variant text-center">
        {instruction}
      </span>
    </div>
  );
}

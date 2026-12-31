import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { CreditCard } from 'lucide-react';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

const START_THRESHOLD = 0.15;
const COMPLETE_THRESHOLD = 0.88;
const MIN_DURATION_MS = 380;
const MAX_DURATION_MS = 1150;

type SwipeFeedback = 'idle' | 'fast' | 'slow' | 'incomplete' | 'ok';

export function SwipeCardMinigame({ onComplete }: MinigameProps) {
  const [progress, setProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [feedback, setFeedback] = useState<SwipeFeedback>('idle');

  const railRef = useRef<HTMLDivElement | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const completedRef = useRef(false);
  const feedbackTimerRef = useRef<number | null>(null);
  const lastHapticStepRef = useRef(0);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showError = (kind: 'fast' | 'slow' | 'incomplete') => {
    setFeedback(kind);
    haptics.minigameError();
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      if (!completedRef.current) {
        setFeedback('idle');
      }
    }, 900);
  };

  const computeRatio = (clientX: number): number => {
    const rail = railRef.current;
    if (!rail) {
      return 0;
    }
    const rect = rail.getBoundingClientRect();
    const usable = Math.max(1, rect.width - 72);
    const raw = (clientX - rect.left - 36) / usable;
    return Math.max(0, Math.min(1, raw));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (completedRef.current) {
      return;
    }
    const ratio = computeRatio(event.clientX);
    if (ratio > START_THRESHOLD) {
      return;
    }
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Safe fallback
    }
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    draggingRef.current = true;
    setIsDragging(true);
    setFeedback('idle');
    startTimeRef.current = performance.now();
    lastHapticStepRef.current = 0;
    setProgress(ratio);
    haptics.swipeTick();
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || completedRef.current) {
      return;
    }
    const ratio = computeRatio(event.clientX);
    setProgress(ratio);

    const step = Math.floor(ratio * 4);
    if (step > lastHapticStepRef.current && step < 4) {
      lastHapticStepRef.current = step;
      haptics.swipeTick();
    }
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || completedRef.current) {
      return;
    }
    draggingRef.current = false;
    setIsDragging(false);

    const finalRatio = computeRatio(event.clientX);
    const startedAt = startTimeRef.current;
    startTimeRef.current = null;

    if (finalRatio < COMPLETE_THRESHOLD || startedAt === null) {
      setProgress(0);
      showError('incomplete');
      return;
    }

    const elapsed = performance.now() - startedAt;
    if (elapsed < MIN_DURATION_MS) {
      setProgress(0);
      showError('fast');
      return;
    }
    if (elapsed > MAX_DURATION_MS) {
      setProgress(0);
      showError('slow');
      return;
    }

    completedRef.current = true;
    setProgress(1);
    setFeedback('ok');
    onComplete();
  };

  const message =
    feedback === 'fast'
      ? 'TROPPO VELOCE • RIPROVA'
      : feedback === 'slow'
        ? 'TROPPO LENTO • RIPROVA'
        : feedback === 'incomplete'
          ? 'STRISCIATA INCOMPLETA • RIPROVA'
          : feedback === 'ok'
            ? 'BADGE ACCETTATO'
            : 'TRASCINA DA SINISTRA A DESTRA';

  const messageClass =
    feedback === 'ok'
      ? 'text-success'
      : feedback === 'idle'
        ? 'text-on-surface-variant'
        : 'text-primary';

  const railBorderClass =
    feedback === 'ok'
      ? 'border-success'
      : feedback === 'idle'
        ? isDragging
          ? 'border-outline-focus'
          : 'border-outline'
        : 'border-primary';

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-xl select-none">
      <div className="flex flex-col gap-gutter-xs text-center">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          LETTORE BADGE
        </span>
        <span className="font-body text-body-md text-on-surface">
          Striscia la tessera a velocità costante fino in fondo
        </span>
      </div>

      <div
        ref={railRef}
        className={`relative w-full h-24 bg-surface border-2 rounded-md p-2 flex items-center touch-none transition-colors duration-state-change ease-state-change ${railBorderClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-4 top-1/2 -translate-y-1/2 h-1 bg-surface-container rounded-full overflow-hidden pointer-events-none"
        >
          <div
            className={`h-full rounded-full ${
              feedback === 'ok' ? 'bg-success' : 'bg-primary'
            }`}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>

        <div
          aria-label="Tessera badge"
          style={{
            left: `calc(${progress} * (100% - 72px) + 4px)`,
          }}
          className={`absolute top-2 bottom-2 w-16 rounded border flex items-center justify-center pointer-events-none transition-colors duration-state-change ease-state-change ${
            feedback === 'ok'
              ? 'bg-success border-success text-on-success'
              : isDragging
                ? 'bg-primary border-primary text-on-primary'
                : 'bg-surface-container border-outline-focus text-on-surface'
          }`}
        >
          <CreditCard className="w-7 h-7" aria-hidden="true" />
        </div>
      </div>

      <div className="min-h-[28px] text-center flex flex-col gap-gutter-xs">
        <span className={`font-code text-label-sm uppercase ${messageClass}`}>
          {message}
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
          FINESTRA IDEALE: 0.4s – 1.1s
        </span>
      </div>
    </div>
  );
}

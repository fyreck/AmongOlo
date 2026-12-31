import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

const TARGET_SEC = 5.0;
const VISIBLE_SEC = 1.0;
const MIN_ACCEPTED_SEC = 4.65;
const MAX_ACCEPTED_SEC = 5.35;

type TimerPhase = 'idle' | 'running' | 'result_fail' | 'result_ok';

export function BlindTimerMinigame({ onComplete }: MinigameProps) {
  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [displayText, setDisplayText] = useState('0.00s');
  const [isHidden, setIsHidden] = useState(false);
  const [feedback, setFeedback] = useState('');

  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const stopLoop = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const handleStart = () => {
    if (completedRef.current) {
      return;
    }
    stopLoop();
    startRef.current = performance.now();
    setPhase('running');
    setIsHidden(false);
    setDisplayText('0.00s');
    setFeedback('');
    haptics.tap();

    const loop = (now: number) => {
      if (startRef.current === null || completedRef.current) {
        return;
      }
      const elapsedSec = (now - startRef.current) / 1000;
      if (elapsedSec >= VISIBLE_SEC) {
        setIsHidden(true);
        setDisplayText('--.-s');
        rafRef.current = null;
        return;
      }
      setDisplayText(`${elapsedSec.toFixed(2)}s`);
      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
  };

  const handleStop = () => {
    if (phase !== 'running' || startRef.current === null || completedRef.current) {
      return;
    }
    stopLoop();
    const elapsedSec = (performance.now() - startRef.current) / 1000;
    startRef.current = null;
    setIsHidden(false);
    setDisplayText(`${elapsedSec.toFixed(2)}s`);

    if (elapsedSec >= MIN_ACCEPTED_SEC && elapsedSec <= MAX_ACCEPTED_SEC) {
      completedRef.current = true;
      setPhase('result_ok');
      setFeedback('SINCRONIZZATO');
      onComplete();
      return;
    }

    setPhase('result_fail');
    setFeedback(elapsedSec < MIN_ACCEPTED_SEC ? 'TROPPO PRESTO' : 'TROPPO TARDI');
    haptics.minigameError();
  };

  const readoutColorClass =
    phase === 'result_ok'
      ? 'text-success border-success'
      : phase === 'result_fail'
        ? 'text-primary border-primary'
        : isHidden
          ? 'text-on-surface-variant border-outline-focus'
          : 'text-on-background border-outline';

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-xl select-none">
      <div className="flex flex-col items-center gap-gutter-xs text-center">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          OBIETTIVO
        </span>
        <span className="font-code text-headline-md text-on-surface tabular-nums">
          {TARGET_SEC.toFixed(1)}s (FINESTRA 4.65s – 5.35s)
        </span>
      </div>

      <div
        className={`w-full bg-surface border-2 rounded-md py-gutter-xl px-gutter-lg flex flex-col items-center justify-center gap-gutter-sm transition-colors duration-state-change ease-state-change ${readoutColorClass}`}
      >
        <span className="font-display text-display-lg tabular-nums">
          {displayText}
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant text-center">
          {phase === 'running'
            ? isHidden
              ? 'CONTA A MENTE • CONTROLLA LA STANZA'
              : 'MEMORIZZA IL RITMO'
            : phase === 'result_ok'
              ? feedback
              : phase === 'result_fail'
                ? feedback
                : 'IL DISPLAY SI OSCURA DOPO 1.0s'}
        </span>
      </div>

      {phase === 'idle' && (
        <Button variant="primary" onClick={handleStart}>
          AVVIA CONTEGGIO
        </Button>
      )}

      {phase === 'running' && (
        <button
          type="button"
          onPointerDown={(event) => {
            event.preventDefault();
            handleStop();
          }}
          className="min-h-[72px] w-full bg-primary hover:bg-primary-hover active:bg-primary-hover border border-primary rounded font-label text-label-lg uppercase text-on-primary touch-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          FERMA A 5.0s
        </button>
      )}

      {phase === 'result_fail' && (
        <Button variant="primary" onClick={handleStart}>
          RIPROVA
        </Button>
      )}
    </div>
  );
}

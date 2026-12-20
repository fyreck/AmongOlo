import { useEffect, useRef, useState } from 'react';

interface TimingMinigameProps {
  onComplete: () => void;
}

const TARGET_MIN = 38;
const TARGET_MAX = 62;
const REQUIRED_HITS = 3;
const CURSOR_SPEED_PER_SEC = 95; // % per second

export function TimingMinigame({ onComplete }: TimingMinigameProps) {
  const [cursorPos, setCursorPos] = useState(10);
  const [hits, setHits] = useState(0);
  const [feedback, setFeedback] = useState<'none' | 'hit' | 'miss'>('none');

  const posRef = useRef(10);
  const dirRef = useRef<1 | -1>(1);
  const lastTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const loop = (now: number) => {
      if (completedRef.current) {
        return;
      }

      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
      }
      const dtSec = Math.min(0.05, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

      let next = posRef.current + dirRef.current * CURSOR_SPEED_PER_SEC * dtSec;
      if (next >= 96) {
        next = 96;
        dirRef.current = -1;
      } else if (next <= 4) {
        next = 4;
        dirRef.current = 1;
      }

      posRef.current = next;
      setCursorPos(next);
      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = (kind: 'hit' | 'miss') => {
    setFeedback(kind);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback('none');
    }, 250);
  };

  const handleCalibrate = () => {
    if (completedRef.current) {
      return;
    }

    const pos = posRef.current;
    const isHit = pos >= TARGET_MIN && pos <= TARGET_MAX;

    if (isHit) {
      const nextHits = hits + 1;
      setHits(nextHits);
      showFeedback('hit');

      if (nextHits >= REQUIRED_HITS) {
        completedRef.current = true;
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        onComplete();
      }
      return;
    }

    setHits(0);
    showFeedback('miss');
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(40);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-xl select-none">
      <div className="flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            CALIBRAZIONI
          </span>
          <span className="font-code text-label-sm uppercase text-on-surface tabular-nums">
            {hits} / {REQUIRED_HITS}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-gutter-sm">
          {Array.from({ length: REQUIRED_HITS }, (_, idx) => (
            <div
              key={idx}
              className={`h-3 rounded border transition-colors duration-state-change ease-state-change ${
                idx < hits
                  ? 'bg-success border-success'
                  : 'bg-surface-container border-outline'
              }`}
            />
          ))}
        </div>
      </div>

      <div
        className={`relative w-full h-16 bg-surface border rounded-md overflow-hidden transition-colors duration-state-change ease-state-change ${
          feedback === 'miss'
            ? 'border-primary'
            : feedback === 'hit'
              ? 'border-success'
              : 'border-outline'
        }`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-y-0 bg-success/35 border-x-2 border-success"
          style={{
            left: `${TARGET_MIN}%`,
            width: `${TARGET_MAX - TARGET_MIN}%`,
          }}
        />
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 w-2 -ml-1 bg-on-primary"
          style={{ left: `${cursorPos}%` }}
        />
      </div>

      <div className="flex flex-col gap-gutter-md">
        <button
          type="button"
          onPointerDown={handleCalibrate}
          className="min-h-[64px] w-full bg-primary hover:bg-primary-hover active:bg-primary-hover text-on-primary rounded border border-primary font-label text-label-lg uppercase touch-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          CALIBRA
        </button>

        <div className="min-h-[24px] text-center">
          {feedback === 'miss' ? (
            <span className="font-code text-label-sm uppercase text-primary">
              FUORI FASE • RIPROVA
            </span>
          ) : feedback === 'hit' ? (
            <span className="font-code text-label-sm uppercase text-success">
              ALLINEAMENTO OK
            </span>
          ) : (
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              FERMA IL CURSORE NEL VERDE
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

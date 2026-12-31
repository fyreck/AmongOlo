import { useCallback, useEffect, useRef, useState } from 'react';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

const ROUND_LENGTHS = [4, 5, 6] as const;
const PAD_COUNT = 4;
const ON_MS = 340;
const GAP_MS = 150;

const PAD_NUMBERS = [
  { id: 0, value: '1', label: 'Numero 1' },
  { id: 1, value: '2', label: 'Numero 2' },
  { id: 2, value: '3', label: 'Numero 3' },
  { id: 3, value: '4', label: 'Numero 4' },
] as const;

function shuffleOrder(previous?: readonly number[]): number[] {
  const base = [0, 1, 2, 3];
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const arr = [...base];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    if (!previous || arr.every((val, idx) => val !== previous[idx])) {
      return arr;
    }
  }
  return previous ? [...previous].reverse() : base;
}

function generateSequence(length: number): number[] {
  const seq: number[] = [];
  for (let i = 0; i < length; i += 1) {
    let candidate = Math.floor(Math.random() * PAD_COUNT);
    let guard = 0;
    while (
      i >= 2 &&
      seq[i - 1] === candidate &&
      seq[i - 2] === candidate &&
      guard < 10
    ) {
      candidate = Math.floor(Math.random() * PAD_COUNT);
      guard += 1;
    }
    seq.push(candidate);
  }
  return seq;
}

type SimonPhase = 'playback' | 'input' | 'error' | 'done';

export function SimonMinigame({ onComplete }: MinigameProps) {
  const [roundIdx, setRoundIdx] = useState(0);
  const [padOrder, setPadOrder] = useState<number[]>(() => shuffleOrder());
  const [sequence, setSequence] = useState<number[]>(() =>
    generateSequence(ROUND_LENGTHS[0]),
  );
  const [inputIndex, setInputIndex] = useState(0);
  const [phase, setPhase] = useState<SimonPhase>('playback');
  const [activePad, setActivePad] = useState<number | null>(null);
  const [activeTone, setActiveTone] = useState<'primary' | 'success' | 'none'>('none');

  const timersRef = useRef<number[]>([]);
  const completedRef = useRef(false);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((item) => item !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
  }, []);

  const playSequence = useCallback(
    (seq: number[]) => {
      clearTimers();
      setPhase('playback');
      setInputIndex(0);
      setActivePad(null);
      setActiveTone('none');

      let cursor = 350;
      for (const pad of seq) {
        schedule(() => {
          if (completedRef.current) {
            return;
          }
          setActivePad(pad);
          setActiveTone('primary');
          haptics.simonPad(pad);
        }, cursor);

        cursor += ON_MS;

        schedule(() => {
          if (completedRef.current) {
            return;
          }
          setActivePad(null);
          setActiveTone('none');
        }, cursor);

        cursor += GAP_MS;
      }

      schedule(() => {
        if (!completedRef.current) {
          setPadOrder((prev) => shuffleOrder(prev));
          setPhase('input');
        }
      }, cursor);
    },
    [clearTimers, schedule],
  );

  useEffect(() => {
    playSequence(sequence);
    return () => clearTimers();
  }, [clearTimers, playSequence, sequence]);

  const handlePadPress = (pad: number) => {
    if (completedRef.current || phase !== 'input') {
      return;
    }

    const expected = sequence[inputIndex];
    if (pad === expected) {
      setActivePad(pad);
      setActiveTone('success');
      schedule(() => {
        setActivePad((curr) => (curr === pad ? null : curr));
        setActiveTone('none');
      }, 180);

      const nextIndex = inputIndex + 1;
      if (nextIndex >= sequence.length) {
        if (roundIdx + 1 >= ROUND_LENGTHS.length) {
          completedRef.current = true;
          clearTimers();
          setPhase('done');
          onComplete();
          return;
        }
        haptics.minigameStep();
        const nextRound = roundIdx + 1;
        setRoundIdx(nextRound);
        setPhase('playback');
        schedule(() => {
          if (!completedRef.current) {
            setSequence(generateSequence(ROUND_LENGTHS[nextRound]));
          }
        }, 550);
        return;
      }

      setInputIndex(nextIndex);
      haptics.minigameSequenceStep();
      return;
    }

    haptics.minigameError();
    setPhase('error');
    setActivePad(pad);
    setActiveTone('primary');
    schedule(() => {
      setActivePad(null);
      setActiveTone('none');
      if (!completedRef.current) {
        playSequence(sequence);
      }
    }, 700);
  };

  const statusText =
    phase === 'playback'
      ? 'OSSERVA LA SEQUENZA'
      : phase === 'error'
        ? 'SEQUENZA ERRATA • RIGUARDA'
        : phase === 'done'
          ? 'SEGNALE CONFERMATO'
          : 'NUMERI MESCOLATI • RIPETI';

  const statusClass =
    phase === 'error'
      ? 'text-primary'
      : phase === 'done'
        ? 'text-success'
        : 'text-on-surface-variant';

  return (
    <div className="w-full max-w-xs mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          ROUND {roundIdx + 1} / {ROUND_LENGTHS.length}
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface tabular-nums">
          {Math.min(inputIndex, sequence.length)} / {sequence.length}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-gutter-md">
        {padOrder.map((pad) => {
          const item = PAD_NUMBERS[pad];
          const isLit = activePad === pad;
          const padClass = isLit
            ? activeTone === 'success'
              ? 'bg-success border-success text-on-success'
              : 'bg-primary border-primary text-on-primary'
            : phase === 'input'
              ? 'bg-surface hover:bg-surface-container border-outline text-on-surface'
              : 'bg-surface border-outline text-on-surface-variant';

          return (
            <button
              key={pad}
              type="button"
              disabled={phase !== 'input'}
              onPointerDown={(event) => {
                event.preventDefault();
                handlePadPress(pad);
              }}
              aria-label={item.label}
              className={`min-h-[112px] aspect-square w-full rounded-md border-2 touch-none flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${padClass}`}
            >
              <span
                className="font-code text-[44px] font-bold leading-none tabular-nums"
                aria-hidden="true"
              >
                {item.value}
              </span>
            </button>
          );
        })}
      </div>

      <div className="min-h-[24px] text-center">
        <span className={`font-code text-label-sm uppercase ${statusClass}`}>
          {statusText}
        </span>
      </div>
    </div>
  );
}

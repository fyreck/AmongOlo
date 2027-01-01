import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface TimerStepperInputProps {
  label: string;
  value: number;
  min: number;
  step: number;
  unit?: string;
  isHost: boolean;
  onChange: (next: number) => void;
  decreaseLabel: string;
  increaseLabel: string;
  inputLabel: string;
  className?: string;
}

export function TimerStepperInput({
  label,
  value,
  min,
  step,
  unit = 's',
  isHost,
  onChange,
  decreaseLabel,
  increaseLabel,
  inputLabel,
  className = '',
}: TimerStepperInputProps) {
  const [draft, setDraft] = useState(() => String(value));
  const [isFocused, setIsFocused] = useState(false);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [isFocused, value]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const clearDebounce = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  const commitValue = (raw: string) => {
    clearDebounce();
    const trimmed = raw.trim();
    const parsed = Number.parseInt(trimmed, 10);
    if (!trimmed || Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, parsed);
    setDraft(String(clamped));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  const handleDecrease = () => {
    clearDebounce();
    const next = Math.max(min, value - step);
    setDraft(String(next));
    if (next !== value) {
      onChange(next);
    }
  };

  const handleIncrease = () => {
    clearDebounce();
    const next = value + step;
    setDraft(String(next));
    onChange(next);
  };

  return (
    <div
      className={`bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm ${className}`}
    >
      <span className="font-code text-label-sm uppercase text-on-surface-variant">
        {label}
      </span>

      {isHost ? (
        <div className="flex items-center justify-between gap-gutter-xs">
          <button
            type="button"
            disabled={value <= min}
            aria-label={decreaseLabel}
            onClick={handleDecrease}
            className="min-h-[44px] min-w-[44px] shrink-0 bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
          >
            <Minus className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="flex-1 min-w-0 flex items-center justify-center gap-1">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={draft}
              aria-label={inputLabel}
              onFocus={() => setIsFocused(true)}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
                setDraft(digits);
                clearDebounce();
                if (digits.length > 0) {
                  const parsed = Number.parseInt(digits, 10);
                  if (!Number.isNaN(parsed) && parsed >= min) {
                    debounceTimerRef.current = window.setTimeout(() => {
                      debounceTimerRef.current = null;
                      if (parsed !== value) {
                        onChange(parsed);
                      }
                    }, 350);
                  }
                }
              }}
              onBlur={() => {
                setIsFocused(false);
                commitValue(draft);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur();
                }
              }}
              className="min-h-[44px] w-24 bg-background border border-outline focus:border-outline-focus focus:ring-0 focus:outline-none rounded px-gutter-xs font-code text-headline-md text-center text-on-surface tabular-nums transition-colors duration-state-change ease-state-change"
            />
            {unit && (
              <span className="font-code text-label-sm uppercase text-on-surface-variant shrink-0">
                {unit}
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label={increaseLabel}
            onClick={handleIncrease}
            className="min-h-[44px] min-w-[44px] shrink-0 bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <span className="font-code text-headline-md text-on-surface tabular-nums min-h-[44px] flex items-center">
          {value}
          {unit}
        </span>
      )}
    </div>
  );
}

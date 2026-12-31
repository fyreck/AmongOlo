import { useEffect } from 'react';
import { Delete } from 'lucide-react';
import { haptics } from '@/lib/haptics';

interface NumericCodePadProps {
  value: string;
  length?: number;
  onChange: (next: string) => void;
  onSubmit?: (code: string) => void;
  disabled?: boolean;
  statusText?: string | null;
  statusVariant?: 'neutral' | 'error' | 'success';
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function NumericCodePad({
  value,
  length = 4,
  onChange,
  onSubmit,
  disabled = false,
  statusText = null,
  statusVariant = 'neutral',
}: NumericCodePadProps) {
  const pushDigit = (digit: string) => {
    if (disabled || value.length >= length) {
      return;
    }
    const next = `${value}${digit}`.slice(0, length);
    if (!(next.length === length && onSubmit)) {
      haptics.tap();
    }
    onChange(next);
    if (next.length === length && onSubmit) {
      onSubmit(next);
    }
  };

  const handleBackspace = () => {
    if (disabled || value.length === 0) {
      return;
    }
    haptics.tap();
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    if (disabled || value.length === 0) {
      return;
    }
    haptics.tap();
    onChange('');
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (disabled) {
        return;
      }
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        if (value.length < length) {
          const next = `${value}${event.key}`.slice(0, length);
          if (!(next.length === length && onSubmit)) {
            haptics.tap();
          }
          onChange(next);
          if (next.length === length && onSubmit) {
            onSubmit(next);
          }
        }
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        if (value.length > 0) {
          haptics.tap();
          onChange(value.slice(0, -1));
        }
      } else if (event.key === 'Escape') {
        if (value.length > 0) {
          haptics.tap();
          onChange('');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, length, onChange, onSubmit, value]);

  const cellBorderClass =
    statusVariant === 'error'
      ? 'border-primary text-primary'
      : statusVariant === 'success'
        ? 'border-success text-success'
        : 'border-outline text-on-background';

  const statusTextClass =
    statusVariant === 'error'
      ? 'text-primary'
      : statusVariant === 'success'
        ? 'text-success'
        : 'text-on-surface-variant';

  return (
    <div className="w-full max-w-xs mx-auto flex flex-col gap-gutter-md select-none">
      <div
        className="grid gap-gutter-sm"
        style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
        aria-label="Codice inserito"
      >
        {Array.from({ length }, (_, idx) => {
          const char = value[idx] ?? '';
          const isCurrent = idx === value.length && !disabled;
          return (
            <div
              key={idx}
              className={`min-h-[64px] bg-surface border rounded flex items-center justify-center font-code text-code-otp tabular-nums transition-colors duration-state-change ease-state-change ${
                isCurrent ? 'border-outline-focus' : cellBorderClass
              }`}
            >
              {char || '·'}
            </div>
          );
        })}
      </div>

      <div className="min-h-[24px] text-center flex items-center justify-center">
        {statusText && (
          <span
            className={`font-code text-label-sm uppercase ${statusTextClass}`}
          >
            {statusText}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-gutter-sm">
        {KEYPAD_DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onPointerDown={(event) => {
              event.preventDefault();
              pushDigit(digit);
            }}
            className="min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container border border-outline rounded font-code text-headline-md text-on-surface tabular-nums touch-none flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onPointerDown={(event) => {
            event.preventDefault();
            handleClear();
          }}
          className="min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container border border-outline rounded font-code text-label-sm uppercase text-on-surface-variant touch-none flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
        >
          CANC
        </button>

        <button
          type="button"
          disabled={disabled}
          onPointerDown={(event) => {
            event.preventDefault();
            pushDigit('0');
          }}
          className="min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container border border-outline rounded font-code text-headline-md text-on-surface tabular-nums touch-none flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          aria-label="Cancella ultima cifra"
          onPointerDown={(event) => {
            event.preventDefault();
            handleBackspace();
          }}
          className="min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container border border-outline rounded text-on-surface-variant touch-none flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
        >
          <Delete className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

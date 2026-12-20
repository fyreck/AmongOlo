import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  legend?: string;
  idPrefix?: string;
}

const PLACEHOLDERS = ['X', 'K', 'R', 'M'] as const;
const CODE_LENGTH = 4;

function sanitizeCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, CODE_LENGTH);
}

export function OtpCodeInput({
  value,
  onChange,
  disabled = false,
  legend = 'CODICE STANZA',
  idPrefix = 'room-otp',
}: OtpCodeInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const normalized = sanitizeCode(value);
  const chars = Array.from({ length: CODE_LENGTH }, (_, i) => normalized[i] ?? '');

  const focusIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(CODE_LENGTH - 1, index));
    inputRefs.current[clamped]?.focus();
  };

  const setCharAt = (index: number, char: string) => {
    const nextChars = [...chars];
    nextChars[index] = char;
    onChange(nextChars.join('').replace(/\s/g, ''));
  };

  const handleInputChange = (index: number, rawValue: string) => {
    const cleaned = sanitizeCode(rawValue);
    if (!cleaned) {
      setCharAt(index, '');
      return;
    }

    if (cleaned.length > 1) {
      const nextChars = [...chars];
      for (let offset = 0; offset < cleaned.length && index + offset < CODE_LENGTH; offset += 1) {
        nextChars[index + offset] = cleaned[offset];
      }
      onChange(nextChars.join(''));
      focusIndex(index + cleaned.length);
      return;
    }

    setCharAt(index, cleaned[0]);
    if (index < CODE_LENGTH - 1) {
      focusIndex(index + 1);
    }
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      if (chars[index]) {
        event.preventDefault();
        setCharAt(index, '');
        return;
      }
      if (index > 0) {
        event.preventDefault();
        setCharAt(index - 1, '');
        focusIndex(index - 1);
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      event.preventDefault();
      focusIndex(index + 1);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = sanitizeCode(event.clipboardData.getData('text'));
    if (!pasted) {
      return;
    }
    onChange(pasted);
    focusIndex(Math.min(pasted.length, CODE_LENGTH - 1));
  };

  return (
    <fieldset className="flex flex-col gap-gutter-sm">
      <legend className="font-code text-label-sm uppercase text-on-surface-variant mb-gutter-sm">
        {legend}
      </legend>
      <div className="grid grid-cols-4 gap-gutter-sm">
        {chars.map((char, index) => (
          <input
            key={`${idPrefix}-${index}`}
            id={`${idPrefix}-${index}`}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={4}
            disabled={disabled}
            value={char}
            placeholder={PLACEHOLDERS[index]}
            aria-label={`Carattere ${index + 1} del codice stanza`}
            onChange={(event) => handleInputChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
            onFocus={(event) => event.target.select()}
            className="min-h-[64px] w-full bg-surface border border-outline focus:border-outline-focus focus:ring-0 focus:outline-none rounded font-code text-code-otp text-center uppercase text-on-surface placeholder:text-on-surface-variant transition-colors duration-state-change ease-state-change disabled:opacity-40"
          />
        ))}
      </div>
    </fieldset>
  );
}

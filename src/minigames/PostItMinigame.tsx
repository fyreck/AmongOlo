import { useEffect, useRef, useState } from 'react';
import { NumericCodePad } from '@/components/minigames/NumericCodePad';
import { SilentHoldFallback } from '@/components/minigames/SilentHoldFallback';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

export function PostItMinigame({ onComplete, context }: MinigameProps) {
  const [code, setCode] = useState('');
  const [statusVariant, setStatusVariant] = useState<'neutral' | 'error' | 'success'>('neutral');
  const [statusText, setStatusText] = useState<string | null>(null);

  const completedRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);

  const expectedCode = context?.postItCode?.trim() ?? '';
  const hasValidExpected = /^\d{4}$/.test(expectedCode);
  const locationLabel = (context?.location || 'STANZA').toUpperCase();

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  if (!hasValidExpected) {
    return (
      <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
        <div className="w-full bg-surface border border-outline rounded-md p-gutter-lg text-center flex flex-col gap-gutter-xs">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            {locationLabel}
          </span>
          <p className="font-body text-body-md text-on-surface">
            Nessun codice post-it configurato per questa stanza. Conferma manualmente.
          </p>
        </div>

        <SilentHoldFallback
          durationMs={4000}
          label="CONFERMA PRESENZA"
          instruction="TIENI PREMUTO 4s PER COMPLETARE"
          onComplete={onComplete}
        />
      </div>
    );
  }

  const handleSubmit = (entered: string) => {
    if (completedRef.current) {
      return;
    }
    if (entered === expectedCode) {
      completedRef.current = true;
      setStatusVariant('success');
      setStatusText('CODICE VERIFICATO');
      onComplete();
      return;
    }

    setStatusVariant('error');
    setStatusText('CODICE ERRATO • CONTROLLA IL POST-IT');
    haptics.minigameError();

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      if (!completedRef.current) {
        setCode('');
      }
    }, 350);
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="w-full bg-surface border border-outline rounded-md p-gutter-md flex flex-col items-center text-center gap-gutter-xs">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          TROVA IL POST-IT IN {locationLabel}
        </span>
        <span className="font-body text-body-md text-on-surface">
          Inserisci il codice a 4 cifre nascosto nella stanza
        </span>
      </div>

      {context?.isTestMode && (
        <div className="w-full bg-surface-container border border-outline-focus rounded px-gutter-md py-gutter-sm text-center">
          <span className="font-code text-label-sm uppercase text-on-background tabular-nums">
            POST-IT SIMULATO: {expectedCode}
          </span>
        </div>
      )}

      <NumericCodePad
        value={code}
        length={4}
        disabled={completedRef.current}
        statusText={statusText}
        statusVariant={statusVariant}
        onChange={(next) => {
          if (statusVariant === 'error' && next.length < 4) {
            setStatusVariant('neutral');
            setStatusText(null);
          }
          setCode(next);
        }}
        onSubmit={handleSubmit}
      />
    </div>
  );
}

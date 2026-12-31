import { useEffect, useRef, useState } from 'react';
import { NumericCodePad } from '@/components/minigames/NumericCodePad';
import { SilentHoldFallback } from '@/components/minigames/SilentHoldFallback';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

export function AlibiMinigame({ onComplete, context }: MinigameProps) {
  const [code, setCode] = useState('');
  const [statusVariant, setStatusVariant] = useState<'neutral' | 'error' | 'success'>('neutral');
  const [statusText, setStatusText] = useState<string | null>(null);

  const completedRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);

  const participants = context?.alibiParticipants ?? [];
  const otherAlive = participants.filter(
    (p) => p.id !== context?.playerId && p.status === 'ALIVE',
  );
  const ownCode = context?.ownAlibiCode ?? '';

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  if (context?.playerStatus === 'GHOST' || otherAlive.length === 0) {
    return (
      <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
        <div className="w-full bg-surface border border-outline rounded-md p-gutter-lg text-center flex flex-col gap-gutter-xs">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            MODALITÀ FANTASMA • MUTISMO ASSOLUTO
          </span>
          <p className="font-body text-body-md text-on-surface">
            Nessuno scambio richiesto. Mantieni premuto per convalidare la missione in silenzio.
          </p>
        </div>

        <SilentHoldFallback
          durationMs={5000}
          label="CONVALIDA IN SILENZIO"
          holdingLabel="CONVALIDA IN CORSO"
          instruction="TIENI PREMUTO 5s SENZA PARLARE"
          onComplete={onComplete}
        />
      </div>
    );
  }

  const showError = (msg: string) => {
    setStatusVariant('error');
    setStatusText(msg);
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

  const handleSubmit = (entered: string) => {
    if (completedRef.current) {
      return;
    }

    if (ownCode && entered === ownCode) {
      showError('NON PUOI USARE IL TUO CODICE');
      return;
    }

    const matched = participants.find(
      (p) => p.id !== context?.playerId && p.code === entered,
    );

    if (matched) {
      if (matched.status !== 'ALIVE') {
        showError('GIOCATORE NON IN VITA');
        return;
      }
      completedRef.current = true;
      setStatusVariant('success');
      setStatusText(`ALIBI CONVALIDATO • ${matched.name.toUpperCase()}`);
      onComplete();
      return;
    }

    showError('CODICE ALIBI NON VALIDO');
  };

  const testTeammate = otherAlive[0];

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md select-none">
      <div className="w-full bg-surface border border-outline rounded-md p-gutter-md flex flex-col items-center text-center gap-gutter-xs">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          SCAMBIO DAL VIVO
        </span>
        <span className="font-body text-body-md text-on-surface">
          Inserisci il codice alibi di un altro giocatore vivo
        </span>
        {ownCode && (
          <span className="font-code text-label-sm uppercase text-on-background tabular-nums mt-gutter-xs">
            IL TUO CODICE: {ownCode}
          </span>
        )}
      </div>

      {context?.isTestMode && testTeammate && (
        <div className="w-full bg-surface-container border border-outline-focus rounded px-gutter-md py-gutter-sm text-center">
          <span className="font-code text-label-sm uppercase text-on-background tabular-nums">
            COMPAGNO TEST ({testTeammate.name}): {testTeammate.code}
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

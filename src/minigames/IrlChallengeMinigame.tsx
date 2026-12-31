import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SilentHoldFallback } from '@/components/minigames/SilentHoldFallback';
import { Button } from '@/components/ui/Button';
import type { MinigameProps } from '@/minigames/types';

const CHALLENGES_BY_KEY: Record<string, readonly string[]> = {
  cucina: [
    'Bevi un bicchiere d’acqua per ricaricare il refrigerante.',
    'Apri e richiudi lo sportello del frigo una volta senza accendere altre luci.',
    'Appoggia entrambe le mani piatte sul piano della cucina per 5 secondi.',
  ],
  salotto: [
    'Siediti sul divano con le braccia incrociate per 5 secondi.',
    'Tocca un cuscino del divano e poi fai mezzo giro su te stesso.',
    'Resta in piedi dietro la poltrona o il divano contando fino a 5.',
  ],
  bagno: [
    'Sciacquati le mani o bagnati leggermente i polsi al lavandino.',
    'Guardati allo specchio e fai un occhiolino silenzioso.',
    'Tocca il bordo del lavandino contando fino a 5 a bassa voce.',
  ],
  garage: [
    'Fai un giro completo intorno al tavolo o a un punto libero della stanza.',
    'Tocca due pareti opposte della stanza camminando con calma.',
    'Poggia la schiena al muro vicino all’uscita per 5 secondi.',
  ],
  cantina: [
    'Tocca due pareti opposte della stanza camminando con calma.',
    'Fai un passo avanti, uno indietro e guarda dietro di te.',
    'Conta 5 secondi immobile rivolto verso la porta.',
  ],
  camera: [
    'Siediti sul bordo del letto per 5 secondi con le mani sulle ginocchia.',
    'Tocca i due angoli vicini della porta e rientra verso il centro.',
    'Resta in piedi ai piedi del letto contando fino a 5.',
  ],
  generic: [
    'Tocca due pareti opposte della stanza camminando con calma.',
    'Fai un giro lento su te stesso controllando la stanza.',
    'Resta fermo in piedi per 5 secondi con le mani dietro la schiena.',
  ],
};

function resolveBucketKey(location: string | undefined): string {
  const normalized = (location ?? '').toLowerCase();
  if (normalized.includes('cucin')) return 'cucina';
  if (normalized.includes('salott') || normalized.includes('soggiorn')) return 'salotto';
  if (normalized.includes('bagn')) return 'bagno';
  if (normalized.includes('garag')) return 'garage';
  if (normalized.includes('cantin')) return 'cantina';
  if (normalized.includes('camer') || normalized.includes('stanz')) return 'camera';
  return 'generic';
}

function deterministicIndex(seed: string, length: number): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % Math.max(1, length);
}

export function IrlChallengeMinigame({ onComplete, context }: MinigameProps) {
  const [offset, setOffset] = useState(0);

  const location = context?.location ?? 'Stanza';
  const bucketKey = resolveBucketKey(location);
  const pool = CHALLENGES_BY_KEY[bucketKey] ?? CHALLENGES_BY_KEY.generic;
  const idx =
    (deterministicIndex(`${context?.taskId ?? 'irl'}:${location}`, pool.length) +
      offset) %
    pool.length;
  const challenge = pool[idx];

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="w-full bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-sm text-center">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          AZIONE IN {location.toUpperCase()}
        </span>
        <p className="font-headline text-headline-md text-on-surface">
          {challenge}
        </p>

        {context?.isTestMode && (
          <div className="pt-gutter-xs">
            <Button
              variant="secondary"
              size="compact"
              onClick={() => setOffset((prev) => prev + 1)}
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CAMBIA SFIDA</span>
            </Button>
          </div>
        )}
      </div>

      <SilentHoldFallback
        durationMs={3000}
        label="MISSIONE ESEGUITA"
        holdingLabel="CONFERMA IN CORSO"
        doneLabel="SFIDA COMPLETATA"
        instruction="TIENI PREMUTO 3s DOPO AVERLA FATTA"
        onComplete={onComplete}
      />
    </div>
  );
}

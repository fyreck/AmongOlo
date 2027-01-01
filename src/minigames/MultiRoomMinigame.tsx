import { useRef, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { SilentHoldFallback } from '@/components/minigames/SilentHoldFallback';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

export interface MultiRoomScenario {
  id: 'POWER' | 'DATA' | 'KEYCARD' | 'SAMPLE';
  title: string;
  step1Desc: string;
  step2Desc: string;
}

export const MULTI_ROOM_SCENARIOS: readonly MultiRoomScenario[] = [
  {
    id: 'POWER',
    title: 'Devia energia',
    step1Desc: 'Attiva i 4 interruttori e invia il carico.',
    step2Desc: 'Stabilizza il carico energetico ricevuto.',
  },
  {
    id: 'DATA',
    title: 'Trasferisci dati',
    step1Desc: 'Scarica il pacchetto dal terminale.',
    step2Desc: 'Carica il pacchetto nel server remoto.',
  },
  {
    id: 'KEYCARD',
    title: 'Chiave magnetica',
    step1Desc: 'Calibra la chiave toccando 1 → 2 → 3 → 4.',
    step2Desc: 'Sblocca il terminale con la chiave calibrata.',
  },
  {
    id: 'SAMPLE',
    title: 'Campione refrigerante',
    step1Desc: 'Preleva il campione dalla vasca.',
    step2Desc: 'Apri le 3 valvole e conferma l’analisi.',
  },
];

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function pickMultiRoomScenario(seed: string): MultiRoomScenario {
  const index = fnv1a32(seed) % MULTI_ROOM_SCENARIOS.length;
  return MULTI_ROOM_SCENARIOS[index];
}

function createShuffledPads(): number[] {
  const arr = [1, 2, 3, 4];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function MultiRoomMinigame({ onComplete, context }: MinigameProps) {
  const [scenarioOffset, setScenarioOffset] = useState(0);
  const [switches, setSwitches] = useState<boolean[]>([false, false, false, false]);
  const [valves, setValves] = useState<boolean[]>([false, false, false]);
  const [padOrder] = useState<number[]>(createShuffledPads);
  const [nextPad, setNextPad] = useState(1);
  const [padError, setPadError] = useState(false);

  const completedRef = useRef(false);

  const currentStep = context?.currentStep ?? 1;
  const totalSteps = context?.totalSteps ?? 2;
  const location = context?.location ?? 'Stanza 1';
  const secondLocation = context?.secondLocation ?? 'Stanza 2';

  const baseScenario = pickMultiRoomScenario(context?.taskId ?? 'multi-room');
  const baseIdx = MULTI_ROOM_SCENARIOS.findIndex((s) => s.id === baseScenario.id);
  const scenario =
    MULTI_ROOM_SCENARIOS[
      (Math.max(0, baseIdx) + scenarioOffset) % MULTI_ROOM_SCENARIOS.length
    ];

  const triggerComplete = () => {
    if (completedRef.current) {
      return;
    }
    completedRef.current = true;
    onComplete();
  };

  const handleToggleSwitch = (idx: number) => {
    if (completedRef.current) {
      return;
    }
    haptics.tap();
    setSwitches((prev) => prev.map((val, i) => (i === idx ? !val : val)));
  };

  const handleToggleValve = (idx: number) => {
    if (completedRef.current) {
      return;
    }
    haptics.tap();
    setValves((prev) => prev.map((val, i) => (i === idx ? !val : val)));
  };

  const handlePadTap = (num: number) => {
    if (completedRef.current) {
      return;
    }
    if (num === nextPad) {
      setPadError(false);
      if (num === 4) {
        setNextPad(5);
        triggerComplete();
        return;
      }
      haptics.minigameSequenceStep();
      setNextPad(num + 1);
      return;
    }
    haptics.minigameError();
    setPadError(true);
    setNextPad(1);
  };

  const allSwitchesOn = switches.every(Boolean);
  const allValvesOn = valves.every(Boolean);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="w-full bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs text-center">
        <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
          {currentStep === 1
            ? `STEP 1 DI ${totalSteps} • ${location.toUpperCase()}`
            : `STEP 2 DI ${totalSteps} • ${secondLocation.toUpperCase()}`}
        </span>
        <span className="font-headline text-headline-md text-on-background">
          {scenario.title}
        </span>
        <p className="font-body text-body-md text-on-surface-variant">
          {currentStep === 1 ? scenario.step1Desc : scenario.step2Desc}
        </p>
        <span
          className={`font-code text-label-sm uppercase mt-gutter-xs ${
            currentStep === 1 ? 'text-on-background' : 'text-success'
          }`}
        >
          {currentStep === 1
            ? `POI VAI IN: ${secondLocation.toUpperCase()}`
            : `STEP 1 COMPLETATO IN ${location.toUpperCase()}`}
        </span>

        {context?.isTestMode && currentStep === 1 && (
          <div className="pt-gutter-xs flex justify-center">
            <Button
              variant="secondary"
              size="compact"
              onClick={() => {
                haptics.tap();
                setScenarioOffset((prev) => prev + 1);
                setSwitches([false, false, false, false]);
                setValves([false, false, false]);
                setNextPad(1);
                setPadError(false);
              }}
              className="w-auto"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CAMBIA SCENARIO</span>
            </Button>
          </div>
        )}
      </div>

      {scenario.id === 'POWER' && currentStep === 1 && (
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-sm">
            {switches.map((isOn, idx) => (
              <button
                key={idx}
                type="button"
                aria-pressed={isOn}
                onClick={() => handleToggleSwitch(idx)}
                className={`min-h-[64px] rounded border-2 font-code text-label-lg uppercase flex items-center justify-center gap-gutter-xs transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  isOn
                    ? 'bg-success border-success text-on-success'
                    : 'bg-surface hover:bg-surface-container border-outline text-on-surface-variant'
                }`}
              >
                {isOn && <Check className="w-5 h-5 shrink-0" aria-hidden="true" />}
                <span>{`LINEA ${idx + 1}: ${isOn ? 'ON' : 'OFF'}`}</span>
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            disabled={!allSwitchesOn}
            onClick={triggerComplete}
          >
            INVIA CARICO
          </Button>
        </div>
      )}

      {scenario.id === 'POWER' && currentStep >= 2 && (
        <SilentHoldFallback
          durationMs={3500}
          label="STABILIZZA CARICO"
          holdingLabel="STABILIZZAZIONE IN CORSO"
          doneLabel="ENERGIA DEVIATA"
          instruction="TIENI PREMUTO 3.5s"
          onComplete={triggerComplete}
        />
      )}

      {scenario.id === 'DATA' && currentStep === 1 && (
        <SilentHoldFallback
          durationMs={3500}
          label="SCARICA PACCHETTO"
          holdingLabel="DOWNLOAD IN CORSO"
          doneLabel="PACCHETTO SCARICATO"
          instruction="TIENI PREMUTO 3.5s"
          onComplete={triggerComplete}
        />
      )}

      {scenario.id === 'DATA' && currentStep >= 2 && (
        <SilentHoldFallback
          durationMs={3500}
          label="CARICA PACCHETTO"
          holdingLabel="UPLOAD IN CORSO"
          doneLabel="DATI TRASFERITI"
          instruction="TIENI PREMUTO 3.5s"
          onComplete={triggerComplete}
        />
      )}

      {scenario.id === 'KEYCARD' && currentStep === 1 && (
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-sm">
            {padOrder.map((num) => {
              const isDone = num < nextPad;
              return (
                <button
                  key={num}
                  type="button"
                  disabled={isDone}
                  onPointerDown={() => handlePadTap(num)}
                  className={`min-h-[84px] rounded-md border-2 font-code text-display-lg-mobile tabular-nums flex items-center justify-center touch-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                    isDone
                      ? 'bg-success border-success text-on-success'
                      : padError
                        ? 'bg-surface-container border-primary text-primary'
                        : 'bg-surface hover:bg-surface-container border-outline text-on-surface'
                  }`}
                >
                  {num}
                </button>
              );
            })}
          </div>
          <span
            className={`font-code text-label-sm uppercase text-center tabular-nums ${
              padError ? 'text-primary' : 'text-on-surface-variant'
            }`}
          >
            {padError
              ? 'ORDINE ERRATO • RIPARTI DA 1'
              : `PROSSIMO: ${Math.min(nextPad, 4)} / 4`}
          </span>
        </div>
      )}

      {scenario.id === 'KEYCARD' && currentStep >= 2 && (
        <SilentHoldFallback
          durationMs={3500}
          label="SBLOCCA TERMINALE"
          holdingLabel="SBLOCCO IN CORSO"
          doneLabel="TERMINALE SBLOCCATO"
          instruction="TIENI PREMUTO 3.5s"
          onComplete={triggerComplete}
        />
      )}

      {scenario.id === 'SAMPLE' && currentStep === 1 && (
        <SilentHoldFallback
          durationMs={3500}
          label="PRELEVA CAMPIONE"
          holdingLabel="PRELIEVO IN CORSO"
          doneLabel="CAMPIONE PRELEVATO"
          instruction="TIENI PREMUTO 3.5s"
          onComplete={triggerComplete}
        />
      )}

      {scenario.id === 'SAMPLE' && currentStep >= 2 && (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            {valves.map((isOn, idx) => (
              <button
                key={idx}
                type="button"
                aria-pressed={isOn}
                onClick={() => handleToggleValve(idx)}
                className={`min-h-[56px] w-full rounded border-2 font-code text-label-lg uppercase flex items-center justify-center gap-gutter-xs transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  isOn
                    ? 'bg-success border-success text-on-success'
                    : 'bg-surface hover:bg-surface-container border-outline text-on-surface-variant'
                }`}
              >
                {isOn && <Check className="w-5 h-5 shrink-0" aria-hidden="true" />}
                <span>{`VALVOLA ${idx + 1}: ${isOn ? 'APERTA' : 'CHIUSA'}`}</span>
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            disabled={!allValvesOn}
            onClick={triggerComplete}
          >
            CONFERMA ANALISI
          </Button>
        </div>
      )}
    </div>
  );
}

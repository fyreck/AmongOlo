import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Circle, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import { MINIGAMES, type MinigameCategory, type MinigameDefinition } from '@/minigames/registry';
import type { MinigameContext } from '@/minigames/types';
import type { PlayerStatus } from '@/types';

interface MinigameTestPageProps {
  onExit: () => void;
}

const TEST_ROOMS = ['Cucina', 'Salotto', 'Bagno', 'Garage', 'Cantina'] as const;

const SIMULATED_POST_IT_CODES: Record<string, string> = {
  Cucina: '2486',
  Salotto: '5193',
  Bagno: '8042',
  Garage: '3761',
  Cantina: '6925',
};

const OWN_TEST_ALIBI = '1357';
const TEAMMATE_TEST_NAME = 'Marco';
const TEAMMATE_TEST_ALIBI = '7391';

const CATEGORY_SECTIONS: ReadonlyArray<{
  key: MinigameCategory;
  label: string;
}> = [
  { key: 'CLASSIC', label: 'CLASSICI' },
  { key: 'PHONE', label: 'TELEFONO & SENSORI' },
  { key: 'IRL', label: 'VITA REALE' },
];

const SHOW_POPUP_DELAY_MS = 750;

export function MinigameTestPage({ onExit }: MinigameTestPageProps) {
  const [selectedRoom, setSelectedRoom] = useState<string>(TEST_ROOMS[0]);
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>('ALIVE');
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [activeMinigame, setActiveMinigame] = useState<MinigameDefinition | null>(
    null,
  );
  const [runNonce, setRunNonce] = useState(0);
  const [testStep, setTestStep] = useState<1 | 2>(1);
  const [isFinishing, setIsFinishing] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  const completingRef = useRef(false);
  const popupTimerRef = useRef<number | null>(null);

  const clearPopupTimer = useCallback(() => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
      popupTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPopupTimer();
    };
  }, [clearPopupTimer]);

  const postItCode = SIMULATED_POST_IT_CODES[selectedRoom] ?? '2486';
  const selectedRoomIndex = TEST_ROOMS.indexOf(
    selectedRoom as (typeof TEST_ROOMS)[number],
  );
  const simulatedSecondRoom =
    TEST_ROOMS[(Math.max(0, selectedRoomIndex) + 1) % TEST_ROOMS.length] ??
    'Salotto';

  const simulatedContext = useMemo<MinigameContext>(() => {
    const id = activeMinigame?.id ?? 'TEST';
    return {
      taskId: `test-${id}-${selectedRoom}-${runNonce}`,
      location: selectedRoom,
      secondLocation: simulatedSecondRoom,
      currentStep: testStep,
      totalSteps: activeMinigame?.isMultiRoom ? 2 : 1,
      variantIndex: runNonce,
      isFake: false,
      playerStatus,
      playerId: 'test-player-self',
      postItCode,
      ownAlibiCode: OWN_TEST_ALIBI,
      alibiParticipants: [
        {
          id: 'test-player-self',
          name: 'Tu',
          role: 'CREW',
          status: playerStatus,
          code: OWN_TEST_ALIBI,
        },
        {
          id: 'test-player-mate',
          name: TEAMMATE_TEST_NAME,
          role: 'CREW',
          status: 'ALIVE',
          code: TEAMMATE_TEST_ALIBI,
        },
        {
          id: 'test-player-ghost',
          name: 'Luca',
          role: 'CREW',
          status: 'GHOST',
          code: '9024',
        },
        {
          id: 'test-player-impostor',
          name: 'Sandro',
          role: 'IMPOSTOR',
          status: 'ALIVE',
          code: '6142',
        },
      ],
      isTestMode: true,
    };
  }, [
    activeMinigame?.id,
    activeMinigame?.isMultiRoom,
    playerStatus,
    postItCode,
    runNonce,
    selectedRoom,
    simulatedSecondRoom,
    testStep,
  ]);

  const handleOpenMinigame = (definition: MinigameDefinition) => {
    haptics.tap();
    clearPopupTimer();
    completingRef.current = false;
    setIsFinishing(false);
    setIsCompleted(false);
    setTestStep(1);
    setRunNonce((prev) => prev + 1);
    setActiveMinigame(definition);
  };

  const handleCloseModal = useCallback(() => {
    haptics.tap();
    clearPopupTimer();
    completingRef.current = false;
    setActiveMinigame(null);
    setTestStep(1);
    setIsFinishing(false);
    setIsCompleted(false);
  }, [clearPopupTimer]);

  const handleRetry = () => {
    haptics.tap();
    clearPopupTimer();
    completingRef.current = false;
    setTestStep(1);
    setIsFinishing(false);
    setIsCompleted(false);
    setRunNonce((prev) => prev + 1);
  };

  const handleComplete = useCallback(() => {
    if (completingRef.current) {
      return;
    }
    if (activeMinigame?.isMultiRoom && testStep === 1) {
      haptics.minigameStep();
      setTestStep(2);
      return;
    }
    completingRef.current = true;
    haptics.minigameComplete();
    setIsFinishing(true);
    if (activeMinigame) {
      setCompletedIds((prev) =>
        prev.includes(activeMinigame.id) ? prev : [...prev, activeMinigame.id],
      );
    }
    clearPopupTimer();
    popupTimerRef.current = window.setTimeout(() => {
      popupTimerRef.current = null;
      setIsCompleted(true);
    }, SHOW_POPUP_DELAY_MS);
  }, [activeMinigame, clearPopupTimer, testStep]);

  const ActiveComponent = activeMinigame?.component ?? null;
  const activeTestRoom =
    activeMinigame?.isMultiRoom && testStep === 2
      ? simulatedSecondRoom
      : selectedRoom;

  return (
    <div className="min-h-screen w-full max-w-md mx-auto flex flex-col bg-background">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <h1 className="font-headline text-headline-md text-on-background uppercase truncate">
            PALESTRA PROVE
          </h1>
          <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
            {MINIGAMES.length} MINI-GIOCHI • {completedIds.length}/{MINIGAMES.length}{' '}
            PROVATI
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            haptics.tap();
            onExit();
          }}
          className="min-h-[44px] px-gutter-md bg-surface hover:bg-surface-container border border-outline rounded font-code text-label-sm uppercase text-on-surface flex items-center gap-gutter-xs shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          <X className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ESCI</span>
        </button>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-gutter-xl flex flex-col gap-gutter-xl">
        <section
          className="bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-md"
          aria-label="Parametri simulatore"
        >
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              STANZA SIMULATA
            </span>
            <div className="flex flex-wrap gap-gutter-sm">
              {TEST_ROOMS.map((roomName) => {
                const isSelected = selectedRoom === roomName;
                return (
                  <button
                    key={roomName}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      haptics.tap();
                      setSelectedRoom(roomName);
                    }}
                    className={`min-h-[44px] px-gutter-md rounded border font-body text-body-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                      isSelected
                        ? 'border-outline-focus bg-surface-container text-on-surface'
                        : 'border-outline bg-background text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {roomName}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              STATO GIOCATORE
            </span>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <button
                type="button"
                aria-pressed={playerStatus === 'ALIVE'}
                onClick={() => {
                  haptics.tap();
                  setPlayerStatus('ALIVE');
                }}
                className={`min-h-[44px] rounded border font-code text-label-sm uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  playerStatus === 'ALIVE'
                    ? 'border-success bg-surface-container text-success'
                    : 'border-outline bg-background text-on-surface-variant'
                }`}
              >
                VIVO
              </button>
              <button
                type="button"
                aria-pressed={playerStatus === 'GHOST'}
                onClick={() => {
                  haptics.tap();
                  setPlayerStatus('GHOST');
                }}
                className={`min-h-[44px] rounded border font-code text-label-sm uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  playerStatus === 'GHOST'
                    ? 'border-outline-focus bg-surface-container text-on-background'
                    : 'border-outline bg-background text-on-surface-variant'
                }`}
              >
                FANTASMA
              </button>
            </div>
          </div>

          <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
            <span>
              POST-IT {selectedRoom.toUpperCase()}: {postItCode}
            </span>
            <span>TUO ALIBI: {OWN_TEST_ALIBI}</span>
            <span>
              COMPAGNO TEST ({TEAMMATE_TEST_NAME.toUpperCase()}):{' '}
              {TEAMMATE_TEST_ALIBI}
            </span>
          </div>
        </section>

        {CATEGORY_SECTIONS.map((section) => {
          const items = MINIGAMES.filter((m) => m.category === section.key);
          return (
            <section key={section.key} className="flex flex-col gap-gutter-sm">
              <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
                {section.label}
              </h2>

              <div className="flex flex-col gap-gutter-sm">
                {items.map((item) => {
                  const isDone = completedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleOpenMinigame(item)}
                      className="w-full text-left bg-surface hover:bg-surface-container active:bg-surface-container border border-outline rounded-md p-gutter-md flex items-center justify-between gap-gutter-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <div className="flex flex-col gap-gutter-xs min-w-0">
                        <span className="font-headline text-headline-md text-on-surface">
                          {item.title}
                        </span>
                        <span className="font-body text-body-md text-on-surface-variant">
                          {item.shortDescription}
                        </span>
                      </div>

                      {isDone ? (
                        <div
                          className="w-10 h-10 rounded bg-success text-on-success flex items-center justify-center shrink-0"
                          aria-label="Provato"
                        >
                          <Check className="w-5 h-5" aria-hidden="true" />
                        </div>
                      ) : (
                        <div
                          className="w-10 h-10 rounded bg-surface-container border border-outline text-on-surface-variant flex items-center justify-center shrink-0"
                          aria-label="Da provare"
                        >
                          <Circle className="w-5 h-5" aria-hidden="true" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        <Button
          variant="secondary"
          disabled={completedIds.length === 0}
          onClick={() => {
            haptics.tap();
            setCompletedIds([]);
          }}
        >
          <RotateCcw className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
          <span>RESETTA SPUNTE</span>
        </Button>
      </main>

      {activeMinigame && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="test-minigame-modal-title"
          className="fixed inset-0 z-30 bg-background select-none flex flex-col"
        >
          <header className="w-full max-w-md mx-auto px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <span className="font-code text-label-sm uppercase text-on-surface-variant truncate tabular-nums">
                {activeMinigame.isMultiRoom
                  ? `${activeTestRoom} • STEP ${testStep}/2`
                  : `${selectedRoom} • ${playerStatus === 'GHOST' ? 'FANTASMA' : 'VIVO'}`}
              </span>
              <h2
                id="test-minigame-modal-title"
                className="font-headline text-headline-md text-on-surface truncate"
              >
                {activeMinigame.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCloseModal}
              className="min-h-[44px] px-gutter-md bg-surface hover:bg-surface-container border border-outline rounded font-code text-label-sm uppercase text-on-surface flex items-center gap-gutter-xs shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CHIUDI</span>
            </button>
          </header>

          <main className="flex-1 w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col items-center justify-center gap-gutter-lg overflow-y-auto">
            {isCompleted ? (
              <div className="w-full bg-surface border border-success rounded-md p-gutter-xl flex flex-col items-center text-center gap-gutter-lg">
                <div className="w-16 h-16 rounded-full bg-success text-on-success flex items-center justify-center">
                  <Check className="w-8 h-8" aria-hidden="true" />
                </div>
                <span className="font-code text-label-lg uppercase text-success">
                  PROVA COMPLETATA
                </span>
                <div className="w-full flex flex-col gap-gutter-sm">
                  <Button variant="primary" onClick={handleRetry}>
                    RIPROVA
                  </Button>
                  <Button variant="secondary" onClick={handleCloseModal}>
                    TORNA ALLA LISTA
                  </Button>
                </div>
              </div>
            ) : ActiveComponent ? (
              <div className={isFinishing ? 'w-full pointer-events-none' : 'w-full'}>
                <ActiveComponent
                  key={`${activeMinigame.id}-${runNonce}-${testStep}`}
                  onComplete={handleComplete}
                  context={simulatedContext}
                />
              </div>
            ) : null}
          </main>
        </div>
      )}
    </div>
  );
}

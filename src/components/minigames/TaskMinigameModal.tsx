import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { computeRoomAlibiCodes, getOwnAlibiCode } from '@/lib/alibiCodes';
import { haptics } from '@/lib/haptics';
import { completeTask } from '@/lib/roomService';
import { getMinigameById } from '@/minigames/registry';
import type { MinigameContext } from '@/minigames/types';
import type { Player, PlayerStatus, Room, Task } from '@/types';

interface TaskMinigameModalProps {
  task: Task | null;
  roomId: string;
  room?: Room;
  players?: Player[];
  tasks?: Task[];
  playerId?: string;
  playerStatus?: PlayerStatus;
  onTaskCompleted: (updated: Task) => void;
  onClose: () => void;
}

interface CompletedStepInfo {
  step: number;
  total: number;
  nextLocation: string | null;
}

const SHOW_POPUP_DELAY_MS = 750;
const POPUP_VISIBLE_DURATION_MS = 1400;

export function TaskMinigameModal({
  task,
  roomId,
  room,
  players,
  tasks,
  playerId,
  playerStatus,
  onTaskCompleted,
  onClose,
}: TaskMinigameModalProps) {
  const [isFinishing, setIsFinishing] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [completedStepInfo, setCompletedStepInfo] =
    useState<CompletedStepInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const completingRef = useRef(false);
  const popupTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (popupTimerRef.current !== null) {
        window.clearTimeout(popupTimerRef.current);
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setIsFinishing(false);
    setIsCompleted(false);
    setCompletedStepInfo(null);
    setError(null);
    completingRef.current = false;
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
      popupTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, [task?.current_step, task?.id]);

  const handleComplete = useCallback(() => {
    if (!task || completingRef.current) {
      return;
    }
    completingRef.current = true;
    setIsFinishing(true);
    setError(null);

    const activeStep = task.current_step ?? 1;
    const totalSteps = task.total_steps ?? 1;
    if (totalSteps > 1 && activeStep < totalSteps) {
      haptics.minigameStep();
      setCompletedStepInfo({
        step: activeStep,
        total: totalSteps,
        nextLocation: task.second_location ?? null,
      });
    } else {
      haptics.minigameComplete();
      setCompletedStepInfo(null);
    }

    const taskId = task.id;

    void completeTask(taskId, roomId)
      .then((updated) => {
        if (!mountedRef.current) {
          return;
        }
        onTaskCompleted(updated);
      })
      .catch((err) => {
        if (!mountedRef.current) {
          return;
        }
        console.error('[AmongOlo:TaskMinigameModal] Errore completamento:', err);
        setError(
          err instanceof Error ? err.message : 'Errore salvataggio task',
        );
      });

    popupTimerRef.current = window.setTimeout(() => {
      popupTimerRef.current = null;
      if (!mountedRef.current) {
        return;
      }
      setIsCompleted(true);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        if (mountedRef.current) {
          onClose();
        }
      }, POPUP_VISIBLE_DURATION_MS);
    }, SHOW_POPUP_DELAY_MS);
  }, [onClose, onTaskCompleted, roomId, task]);

  const alibiEntries = useMemo(() => {
    if (!room || !players || players.length === 0) {
      return [];
    }
    return computeRoomAlibiCodes(
      room.id,
      room.round_started_at ?? room.created_at,
      players,
    );
  }, [players, room]);

  const minigameContext = useMemo<MinigameContext | undefined>(() => {
    if (!task) {
      return undefined;
    }
    const effectivePlayerId = playerId ?? task.player_id;
    const ownAlibiCode = getOwnAlibiCode(alibiEntries, effectivePlayerId) ?? undefined;
    const activeStep = task.current_step ?? 1;
    const totalSteps = task.total_steps ?? 1;
    const duplicateList = (tasks ?? [])
      .filter(
        (t) => t.player_id === effectivePlayerId && t.minigame === task.minigame,
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const variantIdx = duplicateList.findIndex((t) => t.id === task.id);

    return {
      taskId: task.id,
      location: task.location,
      secondLocation: task.second_location ?? undefined,
      currentStep: activeStep,
      totalSteps,
      variantIndex: Math.max(0, variantIdx),
      isFake: task.is_fake,
      playerStatus: playerStatus ?? 'ALIVE',
      playerId: effectivePlayerId,
      postItCode: room?.settings.roomCodes[task.location],
      ownAlibiCode,
      alibiParticipants: alibiEntries.map((entry) => ({
        id: entry.playerId,
        name: entry.name,
        role: entry.role,
        status: entry.status,
        code: entry.code,
      })),
    };
  }, [alibiEntries, playerId, playerStatus, room, task, tasks]);

  if (!task) {
    return null;
  }

  const activeStep = task.current_step ?? 1;
  const totalSteps = task.total_steps ?? 1;
  const isMultiStep = totalSteps > 1;
  const activeLocation =
    isMultiStep && activeStep >= 2 && task.second_location
      ? task.second_location
      : task.location;
  const headerLocationLabel = isMultiStep
    ? `${activeLocation} • STEP ${Math.min(activeStep, totalSteps)}/${totalSteps}`
    : activeLocation;

  const minigameDef = getMinigameById(task.minigame);
  const MinigameComponent = minigameDef?.component ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="minigame-modal-title"
      className="fixed inset-0 z-30 bg-background select-none flex flex-col"
    >
      <header className="w-full max-w-md mx-auto px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <span className="font-code text-label-sm uppercase text-on-surface-variant truncate tabular-nums">
            {headerLocationLabel}
          </span>
          <h2
            id="minigame-modal-title"
            className="font-headline text-headline-md text-on-surface truncate"
          >
            {task.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-gutter-md bg-surface hover:bg-surface-container border border-outline rounded font-code text-label-sm uppercase text-on-surface flex items-center gap-gutter-xs shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          <X className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>CHIUDI</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col items-center justify-center gap-gutter-lg overflow-y-auto">
        {error && (
          <div
            role="alert"
            className="w-full bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="font-body text-body-md text-on-surface">
              {error}
            </span>
          </div>
        )}

        {isCompleted ? (
          <div className="w-full bg-surface border border-success rounded-md p-gutter-xl flex flex-col items-center text-center gap-gutter-md">
            <div className="w-16 h-16 rounded-full bg-success text-on-success flex items-center justify-center">
              <Check className="w-8 h-8" aria-hidden="true" />
            </div>
            <span className="font-code text-label-lg uppercase text-success tabular-nums">
              {completedStepInfo
                ? `STEP ${completedStepInfo.step}/${completedStepInfo.total} COMPLETATO`
                : 'MISSIONE COMPLETATA'}
            </span>
            {completedStepInfo?.nextLocation && (
              <span className="font-code text-label-sm uppercase text-on-background">
                VAI IN {completedStepInfo.nextLocation.toUpperCase()}
              </span>
            )}
          </div>
        ) : MinigameComponent ? (
          <div className={isFinishing ? 'w-full pointer-events-none' : 'w-full'}>
            <MinigameComponent
              key={`${task.id}-${activeStep}`}
              onComplete={handleComplete}
              context={minigameContext}
            />
          </div>
        ) : (
          <div className="w-full bg-surface border border-primary rounded-md p-gutter-lg flex flex-col items-center text-center gap-gutter-md">
            <AlertTriangle
              className="w-8 h-8 text-primary shrink-0"
              aria-hidden="true"
            />
            <span className="font-code text-label-lg uppercase text-primary">
              MINI-GIOCO NON TROVATO
            </span>
            <p className="font-code text-label-sm uppercase text-on-surface-variant">
              ID: {task.minigame}
            </p>
            <Button variant="secondary" onClick={onClose}>
              CHIUDI
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}

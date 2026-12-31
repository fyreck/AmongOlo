import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { AlertTriangle, Check, Circle } from 'lucide-react';
import { AlibiCodeBadge } from '@/components/game/AlibiCodeBadge';
import { ConfirmActionButton } from '@/components/game/ConfirmActionButton';
import { HostResetButton } from '@/components/game/HostResetButton';
import { SabotageBanner } from '@/components/game/SabotageBanner';
import { TaskProgressBar } from '@/components/game/TaskProgressBar';
import { TaskMinigameModal } from '@/components/minigames/TaskMinigameModal';
import { haptics } from '@/lib/haptics';
import {
  callMeeting,
  markPlayerAsBody,
  type RoomSnapshot,
} from '@/lib/roomService';
import {
  ROUND_GRACE_SECONDS,
  type Player,
  type Room,
  type Task,
} from '@/types';

interface CrewGameplayPageProps {
  room: Room;
  players: Player[];
  tasks: Task[];
  playerId: string;
  onRoomUpdated: (updated: Room) => void;
  onTaskUpdated: (updated: Task) => void;
  onPlayerUpdated: (updated: Player) => void;
  onSnapshotChange: (snapshot: RoomSnapshot) => void;
  onResetToLobby: (snapshot: RoomSnapshot) => void;
}

const HOLD_DEAD_DURATION_MS = 2000;

export function CrewGameplayPage({
  room,
  players,
  tasks,
  playerId,
  onRoomUpdated,
  onTaskUpdated,
  onPlayerUpdated,
  onSnapshotChange,
  onResetToLobby,
}: CrewGameplayPageProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isMarkingDead, setIsMarkingDead] = useState(false);
  const [isCallingMeeting, setIsCallingMeeting] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);
  const hapticStepRef = useRef(0);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const playerStatus = currentPlayer?.status ?? 'ALIVE';
  const myTasks = tasks.filter((task) => task.player_id === playerId);

  const sabotageEndsMs = room.sabotage_ends_at
    ? Date.parse(room.sabotage_ends_at)
    : Number.NaN;
  const isSabotageActive =
    !Number.isNaN(sabotageEndsMs) && room.sabotage_ends_at !== null;
  const sabotageRemainingSec = isSabotageActive
    ? Math.max(0, Math.ceil((sabotageEndsMs - nowMs) / 1000))
    : 0;

  const roundStartMs = room.round_started_at
    ? Date.parse(room.round_started_at)
    : Number.NaN;
  const roundElapsedSec = Number.isNaN(roundStartMs)
    ? ROUND_GRACE_SECONDS
    : Math.max(0, (nowMs - roundStartMs) / 1000);
  const emergencyWaitSec = Math.max(
    0,
    Math.ceil(ROUND_GRACE_SECONDS - roundElapsedSec),
  );
  const canCallEmergency =
    playerStatus === 'ALIVE' &&
    !currentPlayer?.emergency_used &&
    !isSabotageActive &&
    emergencyWaitSec === 0 &&
    !isCallingMeeting;

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(intervalId);
  }, []);

  const cancelHold = () => {
    holdStartRef.current = null;
    hapticStepRef.current = 0;
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) {
        window.cancelAnimationFrame(holdRafRef.current);
      }
    };
  }, []);

  const triggerMarkBody = async () => {
    if (isMarkingDead) {
      return;
    }
    setError(null);
    setIsMarkingDead(true);
    haptics.deadConfirm();
    const previousPlayer = currentPlayer;
    if (currentPlayer) {
      onPlayerUpdated({ ...currentPlayer, status: 'BODY' });
    }
    try {
      const updated = await markPlayerAsBody(room.id, playerId);
      onPlayerUpdated(updated);
    } catch (err) {
      if (previousPlayer) {
        onPlayerUpdated(previousPlayer);
      }
      setError(
        err instanceof Error ? err.message : 'Errore segnalazione stato',
      );
    } finally {
      setIsMarkingDead(false);
    }
  };

  const handleHoldStart = (event: PointerEvent<HTMLButtonElement>) => {
    if (isMarkingDead || playerStatus !== 'ALIVE') {
      return;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Safe fallback if browser declines pointer capture
    }
    cancelHold();
    holdCompletedRef.current = false;
    hapticStepRef.current = 0;
    holdStartRef.current = performance.now();
    haptics.deadHoldTick(0);

    const step = (now: number) => {
      if (holdStartRef.current === null) {
        return;
      }
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / HOLD_DEAD_DURATION_MS);
      setHoldProgress(progress);

      if (elapsed >= 1500 && hapticStepRef.current < 3) {
        hapticStepRef.current = 3;
        haptics.deadHoldTick(3);
      } else if (elapsed >= 1000 && hapticStepRef.current < 2) {
        hapticStepRef.current = 2;
        haptics.deadHoldTick(2);
      } else if (elapsed >= 500 && hapticStepRef.current < 1) {
        hapticStepRef.current = 1;
        haptics.deadHoldTick(1);
      }

      if (progress >= 1 && !holdCompletedRef.current) {
        holdCompletedRef.current = true;
        cancelHold();
        void triggerMarkBody();
        return;
      }

      holdRafRef.current = window.requestAnimationFrame(step);
    };

    holdRafRef.current = window.requestAnimationFrame(step);
  };

  const handleReportBody = async () => {
    if (isCallingMeeting || playerStatus !== 'ALIVE') {
      return;
    }
    setError(null);
    setIsCallingMeeting(true);
    try {
      const snapshot = await callMeeting({
        roomId: room.id,
        reason: `Corpo segnalato da ${currentPlayer?.name ?? 'Giocatore'}`,
        isEmergency: false,
      });
      if (snapshot) {
        onSnapshotChange(snapshot);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore segnalazione corpo',
      );
    } finally {
      setIsCallingMeeting(false);
    }
  };

  const handleEmergency = async () => {
    if (!canCallEmergency) {
      return;
    }
    setError(null);
    setIsCallingMeeting(true);
    try {
      const snapshot = await callMeeting({
        roomId: room.id,
        reason: "Riunione d'emergenza",
        isEmergency: true,
        callerPlayerId: playerId,
      });
      if (snapshot) {
        onSnapshotChange(snapshot);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore avvio emergenza',
      );
    } finally {
      setIsCallingMeeting(false);
    }
  };

  if (playerStatus === 'BODY') {
    return (
      <div className="min-h-screen w-full max-w-md mx-auto bg-background px-page-margin py-gutter-xl flex flex-col justify-between gap-section">
        <div />

        <main className="flex flex-col items-center text-center gap-gutter-md">
          <h1 className="font-display text-display-lg-mobile uppercase text-primary">
            SEI A TERRA
          </h1>
          <p className="font-code text-label-sm uppercase text-on-surface-variant">
            SILENZIO ASSOLUTO FINO ALLA RIUNIONE
          </p>
          {error && (
            <div
              role="alert"
              className="w-full bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm text-left mt-gutter-md"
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
        </main>

        <footer className="flex justify-center">
          {isHost && (
            <HostResetButton
              roomId={room.id}
              onResetComplete={onResetToLobby}
              onError={setError}
            />
          )}
        </footer>
      </div>
    );
  }

  const emergencyLabel = currentPlayer?.emergency_used
    ? 'EMERGENZA USATA'
    : isSabotageActive
      ? 'EMERGENZA BLOCCATA'
      : emergencyWaitSec > 0
        ? `EMERGENZA (${emergencyWaitSec}s)`
        : 'EMERGENZA';

  return (
    <div className="min-h-screen w-full max-w-md mx-auto flex flex-col">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex flex-col gap-gutter-md">
        <TaskProgressBar tasks={tasks} variant="compact" />

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="inline-flex items-center gap-gutter-sm bg-surface border border-outline rounded px-gutter-md py-1.5">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                playerStatus === 'GHOST' ? 'bg-on-surface-variant' : 'bg-success'
              }`}
              aria-hidden="true"
            />
            <span className="font-code text-label-sm uppercase text-on-surface">
              {playerStatus === 'GHOST'
                ? 'FANTASMA • MUTISMO ASSOLUTO'
                : 'CIVILE • IN VITA'}
            </span>
          </div>

          <div className="flex items-center gap-gutter-sm shrink-0">
            {playerStatus === 'ALIVE' && (
              <AlibiCodeBadge room={room} players={players} playerId={playerId} />
            )}

            {isHost && (
              <HostResetButton
                roomId={room.id}
                onResetComplete={onResetToLobby}
                onError={setError}
              />
            )}
          </div>
        </div>
      </header>

      <main
        className={`flex-1 px-page-margin py-gutter-lg flex flex-col gap-gutter-md ${
          playerStatus === 'ALIVE' ? 'pb-48' : 'pb-gutter-xl'
        }`}
      >
        {isSabotageActive && (
          <SabotageBanner
            room={room}
            players={players}
            playerId={playerId}
            canDefuse={playerStatus === 'ALIVE'}
            remainingSeconds={sabotageRemainingSec}
            onRoomUpdated={onRoomUpdated}
            onError={setError}
          />
        )}

        {error && (
          <div
            role="alert"
            className="bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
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

        <h1 className="font-code text-label-sm uppercase text-on-surface-variant">
          LE TUE MISSIONI
        </h1>

        <div className="flex flex-col gap-gutter-md">
          {myTasks.map((task) => (
            <button
              key={task.id}
              type="button"
              disabled={task.completed}
              onClick={() => {
                setError(null);
                setSelectedTask(task);
              }}
              className={`w-full text-left bg-surface border border-outline rounded-md p-gutter-lg flex items-center justify-between gap-gutter-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                task.completed
                  ? 'cursor-default'
                  : 'hover:bg-surface-container active:bg-surface-container'
              }`}
            >
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  {task.location}
                </span>
                <span
                  className={`font-headline text-headline-md text-on-surface ${
                    task.completed ? 'line-through text-on-surface-variant' : ''
                  }`}
                >
                  {task.title}
                </span>
              </div>

              {task.completed ? (
                <div
                  className="w-10 h-10 rounded bg-success text-on-success flex items-center justify-center shrink-0"
                  aria-label="Completata"
                >
                  <Check className="w-5 h-5" aria-hidden="true" />
                </div>
              ) : (
                <div
                  className="w-10 h-10 rounded bg-surface-container border border-outline text-on-surface-variant flex items-center justify-center shrink-0"
                  aria-label="Da fare"
                >
                  <Circle className="w-5 h-5" aria-hidden="true" />
                </div>
              )}
            </button>
          ))}
        </div>
      </main>

      {playerStatus === 'ALIVE' && (
        <footer className="fixed bottom-0 inset-x-0 z-20 bg-background border-t border-outline">
          <div className="max-w-md mx-auto px-page-margin py-gutter-md flex flex-col gap-gutter-sm">
            <ConfirmActionButton
              label={emergencyLabel}
              confirmLabel="CONFERMA EMERGENZA"
              disabled={!canCallEmergency}
              className="bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface border-outline"
              onConfirm={handleEmergency}
            />

            <div className="grid grid-cols-2 gap-gutter-sm">
              <ConfirmActionButton
                label={isCallingMeeting ? 'INVIO' : 'SEGNALA CORPO'}
                confirmLabel="CONFERMA CORPO"
                disabled={isCallingMeeting}
                className="bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface border-primary"
                onConfirm={handleReportBody}
              />

              <button
                type="button"
                disabled={isMarkingDead}
                onPointerDown={handleHoldStart}
                onPointerUp={cancelHold}
                onPointerLeave={cancelHold}
                onPointerCancel={cancelHold}
                onLostPointerCapture={cancelHold}
                onContextMenu={(event) => event.preventDefault()}
                className="relative overflow-hidden select-none touch-none min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface rounded border border-outline px-gutter-sm py-gutter-xs flex flex-col items-center justify-center text-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
              >
                <span className="font-label text-label-lg uppercase">
                  {isMarkingDead ? 'REGISTRAZIONE' : 'SONO MORTO'}
                </span>
                <span className="font-code text-label-sm text-on-surface-variant">
                  (tieni premuto 2s)
                </span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 h-1 bg-primary"
                  style={{ width: `${Math.round(holdProgress * 100)}%` }}
                />
              </button>
            </div>
          </div>
        </footer>
      )}

      <TaskMinigameModal
        task={selectedTask}
        roomId={room.id}
        room={room}
        players={players}
        playerId={playerId}
        playerStatus={playerStatus}
        onTaskCompleted={onTaskUpdated}
        onClose={() => setSelectedTask(null)}
      />
    </div>
  );
}

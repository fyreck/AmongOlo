import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Circle } from 'lucide-react';
import { HostResetButton } from '@/components/game/HostResetButton';
import { TaskProgressBar } from '@/components/game/TaskProgressBar';
import { Button } from '@/components/ui/Button';
import {
  completeTask,
  markPlayerAsBody,
  type RoomSnapshot,
} from '@/lib/roomService';
import type { Player, Room, Task } from '@/types';

interface CrewGameplayPageProps {
  room: Room;
  players: Player[];
  tasks: Task[];
  playerId: string;
  onTaskUpdated: (updated: Task) => void;
  onPlayerUpdated: (updated: Player) => void;
  onResetToLobby: (snapshot: RoomSnapshot) => void;
}

const HOLD_DEAD_DURATION_MS = 2000;

export function CrewGameplayPage({
  room,
  players,
  tasks,
  playerId,
  onTaskUpdated,
  onPlayerUpdated,
  onResetToLobby,
}: CrewGameplayPageProps) {
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isMarkingDead, setIsMarkingDead] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const playerStatus = currentPlayer?.status ?? 'ALIVE';
  const myTasks = tasks.filter((task) => task.player_id === playerId);

  const cancelHold = () => {
    holdStartRef.current = null;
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
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(120);
    }
    try {
      const updated = await markPlayerAsBody(room.id, playerId);
      onPlayerUpdated(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore segnalazione stato',
      );
    } finally {
      setIsMarkingDead(false);
    }
  };

  const handleHoldStart = () => {
    if (isMarkingDead || playerStatus !== 'ALIVE') {
      return;
    }
    cancelHold();
    holdCompletedRef.current = false;
    holdStartRef.current = performance.now();

    const step = (now: number) => {
      if (holdStartRef.current === null) {
        return;
      }
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / HOLD_DEAD_DURATION_MS);
      setHoldProgress(progress);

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

  const handleCompleteSelectedTask = async () => {
    if (!selectedTask || selectedTask.completed || isCompleting) {
      return;
    }

    setError(null);
    setIsCompleting(true);
    try {
      const updated = await completeTask(selectedTask.id, room.id);
      onTaskUpdated(updated);
      setSelectedTask(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore completamento task',
      );
    } finally {
      setIsCompleting(false);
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

          {isHost && (
            <HostResetButton
              roomId={room.id}
              onResetComplete={onResetToLobby}
              onError={setError}
            />
          )}
        </div>
      </header>

      <main
        className={`flex-1 px-page-margin py-gutter-lg flex flex-col gap-gutter-md ${
          playerStatus === 'ALIVE' ? 'pb-36' : 'pb-gutter-xl'
        }`}
      >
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

        {notice && (
          <div
            role="status"
            className="bg-surface border border-outline rounded p-gutter-md"
          >
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              {notice}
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
                setNotice(null);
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
          <div className="max-w-md mx-auto px-page-margin py-gutter-md grid grid-cols-2 gap-gutter-sm">
            <button
              type="button"
              onClick={() =>
                setNotice('Segnalazione corpo disponibile nello Sprint 4')
              }
              className="min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface rounded border border-primary px-gutter-sm py-gutter-xs flex items-center justify-center text-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <span className="font-label text-label-lg uppercase">
                SEGNALA CORPO
              </span>
            </button>

            <button
              type="button"
              disabled={isMarkingDead}
              onPointerDown={handleHoldStart}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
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
        </footer>
      )}

      {selectedTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
          className="fixed inset-0 z-30 bg-background flex items-center justify-center px-page-margin"
        >
          <div className="w-full max-w-md bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-gutter-xs">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                {selectedTask.location}
              </span>
              <h2
                id="task-modal-title"
                className="font-headline text-headline-md text-on-surface"
              >
                {selectedTask.title}
              </h2>
            </header>

            <p className="font-code text-label-sm uppercase text-on-surface-variant bg-background border border-outline rounded p-gutter-md">
              MINIGIOCO: {selectedTask.minigame} • SPRINT 3
            </p>

            <div className="flex flex-col gap-gutter-sm">
              <Button
                variant="primary"
                disabled={isCompleting}
                onClick={() => void handleCompleteSelectedTask()}
              >
                {isCompleting ? 'SALVATAGGIO' : 'COMPLETA (TEST)'}
              </Button>
              <Button
                variant="secondary"
                disabled={isCompleting}
                onClick={() => setSelectedTask(null)}
              >
                CHIUDI
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Circle, Crosshair, Lock, Zap } from 'lucide-react';
import { AlibiCodeBadge } from '@/components/game/AlibiCodeBadge';
import { ConfirmActionButton } from '@/components/game/ConfirmActionButton';
import { HostResetButton } from '@/components/game/HostResetButton';
import { SabotageBanner } from '@/components/game/SabotageBanner';
import { TaskProgressBar } from '@/components/game/TaskProgressBar';
import { TaskMinigameModal } from '@/components/minigames/TaskMinigameModal';
import { pickAlibiTarget } from '@/lib/alibiCodes';
import { haptics } from '@/lib/haptics';
import {
  callMeeting,
  recordImpostorKill,
  startSabotage,
  type RoomSnapshot,
} from '@/lib/roomService';
import type { Player, Room, Task } from '@/types';

interface ImpostorGameplayPageProps {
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

const RING_RADIUS = 70;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function computeRemainingSeconds(
  cooldownSeconds: number,
  roundStartedAt: string | null,
  lastKillAt: string | null,
  nowMs: number,
): number {
  const startMs = roundStartedAt ? Date.parse(roundStartedAt) : Number.NaN;
  const killMs = lastKillAt ? Date.parse(lastKillAt) : Number.NaN;

  let anchorMs = Number.NaN;
  if (!Number.isNaN(startMs) && !Number.isNaN(killMs)) {
    anchorMs = Math.max(startMs, killMs);
  } else if (!Number.isNaN(killMs)) {
    anchorMs = killMs;
  } else if (!Number.isNaN(startMs)) {
    anchorMs = startMs;
  }

  if (Number.isNaN(anchorMs)) {
    return 0;
  }

  const targetMs = anchorMs + cooldownSeconds * 1000;
  const remaining = Math.ceil((targetMs - nowMs) / 1000);
  return Math.max(0, Math.min(cooldownSeconds, remaining));
}

function formatTimer(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function ImpostorGameplayPage({
  room,
  players,
  tasks,
  playerId,
  onRoomUpdated,
  onTaskUpdated,
  onPlayerUpdated,
  onSnapshotChange,
  onResetToLobby,
}: ImpostorGameplayPageProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isRecordingKill, setIsRecordingKill] = useState(false);
  const [isStartingSabotage, setIsStartingSabotage] = useState(false);
  const [isCallingMeeting, setIsCallingMeeting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const isGhost = currentPlayer?.status === 'GHOST';
  const partners = players.filter(
    (p) => p.role === 'IMPOSTOR' && p.id !== playerId,
  );
  const fakeTasks = tasks.filter((t) => t.player_id === playerId);

  const cooldownTotal = room.settings.cooldown;
  const remainingSeconds = computeRemainingSeconds(
    cooldownTotal,
    room.round_started_at,
    currentPlayer?.last_kill_at ?? null,
    nowMs,
  );
  const canKill = !isGhost && remainingSeconds === 0 && !isRecordingKill;

  const sabotageEndsMs = room.sabotage_ends_at
    ? Date.parse(room.sabotage_ends_at)
    : Number.NaN;
  const isSabotageActive =
    !Number.isNaN(sabotageEndsMs) && room.sabotage_ends_at !== null;
  const sabotageRemainingSec = isSabotageActive
    ? Math.max(0, Math.ceil((sabotageEndsMs - nowMs) / 1000))
    : 0;

  const sabotageCooldownTotal = room.settings.sabotageCooldown;
  const sabotageDurationTotal = room.settings.sabotageDuration;
  const sabotageCooldownRemainingSec = computeRemainingSeconds(
    sabotageCooldownTotal,
    room.round_started_at,
    room.last_sabotage_ended_at,
    nowMs,
  );

  const canSabotage =
    !isGhost &&
    !isSabotageActive &&
    sabotageCooldownRemainingSec === 0 &&
    !isStartingSabotage;

  const progressRatio =
    cooldownTotal > 0 ? remainingSeconds / cooldownTotal : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);

  const prevRemainingRef = useRef<number>(remainingSeconds);

  useEffect(() => {
    if (!isGhost && prevRemainingRef.current > 0 && remainingSeconds === 0) {
      haptics.killReady();
    }
    prevRemainingRef.current = remainingSeconds;
  }, [isGhost, remainingSeconds]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleRecordKill = async () => {
    if (!canKill) {
      return;
    }

    setError(null);
    setIsRecordingKill(true);
    haptics.killRecorded();

    try {
      const updated = await recordImpostorKill(room.id, playerId);
      onPlayerUpdated(updated);
      setNowMs(Date.now());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore registrazione kill',
      );
    } finally {
      setIsRecordingKill(false);
    }
  };

  const handleStartSabotage = async () => {
    if (!canSabotage) {
      return;
    }

    setError(null);
    setIsStartingSabotage(true);
    haptics.sabotageStarted();
    try {
      const updated = await startSabotage(room.id);
      onRoomUpdated(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore avvio sabotaggio',
      );
    } finally {
      setIsStartingSabotage(false);
    }
  };

  const handleReportBody = async () => {
    if (isGhost || isCallingMeeting) {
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

  const badgeText = isGhost
    ? 'IMPOSTORE • FANTASMA'
    : partners.length > 0
      ? `IMPOSTORE • SOCIO: ${partners.map((p) => p.name.toUpperCase()).join(', ')}`
      : 'IMPOSTORE • SOLITARIO';

  const sabotageButtonText = isGhost
    ? 'SABOTAGGIO NON DISPONIBILE'
    : isSabotageActive
      ? `SABOTAGGIO ATTIVO (${formatTimer(sabotageRemainingSec)})`
      : sabotageCooldownRemainingSec > 0
        ? `COOLDOWN SABOTAGGIO (${formatTimer(sabotageCooldownRemainingSec)})`
        : isStartingSabotage
          ? 'AVVIO SABOTAGGIO'
          : `AVVIA SABOTAGGIO (${sabotageDurationTotal >= 60 ? formatTimer(sabotageDurationTotal) : `${sabotageDurationTotal}s`})`;

  return (
    <div className="min-h-screen w-full max-w-md mx-auto flex flex-col">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex flex-col gap-gutter-md">
        <TaskProgressBar tasks={tasks} variant="compact" />

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="inline-flex items-center gap-gutter-sm bg-surface border border-primary rounded px-gutter-md py-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full bg-primary shrink-0"
              aria-hidden="true"
            />
            <span className="font-code text-label-sm uppercase text-on-surface truncate">
              {badgeText}
            </span>
          </div>

          <div className="flex items-center gap-gutter-sm shrink-0">
            {!isGhost && (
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

      <main className="flex-1 px-page-margin py-gutter-lg pb-gutter-xl flex flex-col gap-gutter-lg">
        {isSabotageActive && !isGhost && (
          <SabotageBanner
            room={room}
            players={players}
            playerId={playerId}
            canDefuse={false}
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

        <section
          className="bg-surface border border-outline rounded-md p-gutter-lg flex flex-col items-center gap-gutter-lg"
          aria-label="Cooldown Kill"
        >
          <div className="relative w-44 h-44 flex items-center justify-center">
            <svg
              className="w-44 h-44 -rotate-90"
              viewBox="0 0 160 160"
              aria-hidden="true"
            >
              <circle
                cx="80"
                cy="80"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                className="text-outline"
              />
              <circle
                cx="80"
                cy="80"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
                className="text-primary"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-gutter-xs text-center">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                COOLDOWN KILL
              </span>
              <span className="font-display text-display-lg-mobile text-on-background tabular-nums">
                {formatTimer(remainingSeconds)}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={!canKill}
            onClick={() => void handleRecordKill()}
            className={`min-h-[56px] w-full rounded border px-gutter-lg py-gutter-md flex items-center justify-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
              canKill
                ? 'bg-primary hover:bg-primary-hover active:bg-primary-hover border-primary text-on-primary'
                : 'bg-surface-container border-outline text-on-surface-variant cursor-not-allowed'
            }`}
          >
            {canKill ? (
              <Crosshair className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <span className="font-label text-label-lg uppercase">
              {isRecordingKill ? 'REGISTRAZIONE' : 'REGISTRA KILL'}
            </span>
          </button>
        </section>

        <button
          type="button"
          disabled={!canSabotage}
          onClick={() => void handleStartSabotage()}
          className={`min-h-[56px] w-full rounded border px-gutter-lg py-gutter-md flex items-center justify-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
            canSabotage
              ? 'bg-primary hover:bg-primary-hover active:bg-primary-hover text-on-primary border-primary'
              : 'bg-surface-container text-on-surface-variant border-outline opacity-60 cursor-not-allowed'
          }`}
        >
          <Zap className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="font-label text-label-lg uppercase tabular-nums">
            {sabotageButtonText}
          </span>
        </button>

        <section className="flex flex-col gap-gutter-sm" aria-label="Task esca">
          <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
            TASK ESCA
          </h2>
          <div className="flex flex-col gap-gutter-sm">
            {fakeTasks.map((task) => {
              const totalSteps = task.total_steps ?? 1;
              const currentStep = task.current_step ?? 1;
              const isMultiStep = totalSteps > 1;
              const activeLocation =
                isMultiStep && currentStep >= 2 && task.second_location
                  ? task.second_location
                  : task.location;
              const locationLabel = isMultiStep
                ? `${activeLocation} • STEP ${Math.min(currentStep, totalSteps)}/${totalSteps}`
                : activeLocation;
              const alibiTarget =
                task.minigame === 'ALIBI' && !task.completed && !isGhost
                  ? pickAlibiTarget(task.id, playerId, players)
                  : null;
              return (
                <button
                  key={task.id}
                  type="button"
                  disabled={task.completed}
                  onClick={() => {
                    setError(null);
                    setSelectedTask(task);
                  }}
                  className={`min-h-[56px] w-full text-left bg-surface border border-outline rounded p-gutter-md flex items-center justify-between gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                    task.completed
                      ? 'cursor-default'
                      : 'hover:bg-surface-container active:bg-surface-container'
                  }`}
                >
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
                      {locationLabel}
                    </span>
                    <span
                      className={`font-body text-body-md text-on-surface-variant ${
                        task.completed ? 'line-through' : ''
                      }`}
                    >
                      {task.title}
                    </span>
                    {!task.completed && isMultiStep && currentStep === 1 && task.second_location && (
                      <span className="font-code text-label-sm uppercase text-on-surface-variant truncate">
                        POI: {task.second_location}
                      </span>
                    )}
                    {!task.completed && isMultiStep && currentStep >= 2 && (
                      <span className="font-code text-label-sm uppercase text-success truncate">
                        STEP 1 COMPLETATO • ULTIMA FASE
                      </span>
                    )}
                    {alibiTarget && (
                      <span className="font-code text-label-sm uppercase text-on-background truncate">
                        CHIEDI A: {alibiTarget.name}
                      </span>
                    )}
                  </div>

                  {task.completed ? (
                    <div
                      className="w-8 h-8 rounded bg-success text-on-success flex items-center justify-center shrink-0"
                      aria-label="Completata"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </div>
                  ) : isMultiStep && currentStep >= 2 ? (
                    <div
                      className="w-8 h-8 rounded bg-surface-container border border-success text-success font-code text-label-sm tabular-nums flex items-center justify-center shrink-0"
                      aria-label={`Step ${currentStep} di ${totalSteps}`}
                    >
                      1/2
                    </div>
                  ) : (
                    <div
                      className="w-8 h-8 rounded bg-surface-container border border-outline text-on-surface-variant flex items-center justify-center shrink-0"
                      aria-label="Apri mini-gioco"
                    >
                      <Circle className="w-4 h-4" aria-hidden="true" />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {!isGhost && (
        <footer className="sticky bottom-0 z-20 w-full bg-background border-t border-outline">
          <div className="max-w-md mx-auto px-page-margin py-gutter-md">
            <ConfirmActionButton
              label={isCallingMeeting ? 'INVIO' : 'SEGNALA CORPO'}
              confirmLabel="CONFERMA CORPO"
              disabled={isCallingMeeting}
              className="bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface border-primary"
              onConfirm={handleReportBody}
            />
          </div>
        </footer>
      )}

      <TaskMinigameModal
        task={selectedTask}
        roomId={room.id}
        room={room}
        players={players}
        tasks={tasks}
        playerId={playerId}
        playerStatus={currentPlayer?.status ?? 'ALIVE'}
        onTaskCompleted={onTaskUpdated}
        onClose={() => setSelectedTask(null)}
      />
    </div>
  );
}

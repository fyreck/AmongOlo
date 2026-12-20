import { useEffect, useState } from 'react';
import { AlertTriangle, Crosshair, Lock, Zap } from 'lucide-react';
import { HostResetButton } from '@/components/game/HostResetButton';
import { TaskProgressBar } from '@/components/game/TaskProgressBar';
import {
  recordImpostorKill,
  type RoomSnapshot,
} from '@/lib/roomService';
import type { Player, Room, Task } from '@/types';

interface ImpostorGameplayPageProps {
  room: Room;
  players: Player[];
  tasks: Task[];
  playerId: string;
  onPlayerUpdated: (updated: Player) => void;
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
  onPlayerUpdated,
  onResetToLobby,
}: ImpostorGameplayPageProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isRecordingKill, setIsRecordingKill] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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

  const progressRatio =
    cooldownTotal > 0 ? remainingSeconds / cooldownTotal : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);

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
    setNotice(null);
    setIsRecordingKill(true);

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(80);
    }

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

  const badgeText = isGhost
    ? 'IMPOSTORE • FANTASMA'
    : partners.length > 0
      ? `IMPOSTORE • SOCIO: ${partners.map((p) => p.name.toUpperCase()).join(', ')}`
      : 'IMPOSTORE • SOLITARIO';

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

          {isHost && (
            <HostResetButton
              roomId={room.id}
              onResetComplete={onResetToLobby}
              onError={setError}
            />
          )}
        </div>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-32 flex flex-col gap-gutter-lg">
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
          disabled
          aria-disabled="true"
          className="min-h-[56px] w-full bg-surface-container text-on-surface-variant rounded border border-outline px-gutter-lg py-gutter-md flex items-center justify-center gap-gutter-sm opacity-60 cursor-not-allowed"
        >
          <Zap className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="font-label text-label-lg uppercase">
            AVVIA SABOTAGGIO (SPRINT 4)
          </span>
        </button>

        <section className="flex flex-col gap-gutter-sm" aria-label="Task esca">
          <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
            TASK ESCA
          </h2>
          <div className="bg-surface border border-outline rounded p-gutter-md flex flex-col gap-gutter-sm">
            {fakeTasks.map((task, idx) => (
              <div key={task.id} className="flex flex-col gap-gutter-sm">
                {idx > 0 && (
                  <div className="w-full border-t border-outline" role="separator" />
                )}
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-code text-label-sm uppercase text-on-surface-variant">
                    {task.location}
                  </span>
                  <span className="font-body text-body-md text-on-surface-variant text-right">
                    {task.title}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="fixed bottom-0 inset-x-0 z-20 bg-background border-t border-outline">
        <div className="max-w-md mx-auto px-page-margin py-gutter-md">
          <button
            type="button"
            onClick={() =>
              setNotice('Segnalazione corpo disponibile nello Sprint 4')
            }
            className="min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface rounded border border-primary px-gutter-lg py-gutter-md flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <span className="font-label text-label-lg uppercase">
              SEGNALA CORPO
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
}

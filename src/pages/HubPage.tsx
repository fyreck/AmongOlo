import { useState } from 'react';
import {
  AlertTriangle,
  LogOut,
  Megaphone,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TaskProgressBar } from '@/components/game/TaskProgressBar';
import { Button } from '@/components/ui/Button';
import { playSynthesizedSiren, unlockSirenAudio } from '@/lib/sirenAudio';
import type { Player, Room, Task } from '@/types';

interface HubPageProps {
  room: Room;
  players: Player[];
  tasks: Task[];
  isRefreshing: boolean;
  syncError: string | null;
  onExit: () => void;
}

export function HubPage({
  room,
  players,
  tasks,
  isRefreshing,
  syncError,
  onExit,
}: HubPageProps) {
  const [sirenEnabled, setSirenEnabled] = useState(false);
  const [isTestingAudio, setIsTestingAudio] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const aliveCount = players.filter((p) => p.status === 'ALIVE').length;

  const statusLabel =
    room.status === 'LOBBY'
      ? `IN ATTESA IN LOBBY • ${players.length} GIOCATORI`
      : room.status === 'REVEAL'
        ? `ASSEGNAZIONE RUOLI • ${aliveCount} VIVI`
        : room.status === 'PLAYING'
          ? `PARTITA IN CORSO • ${aliveCount} VIVI`
          : `FASE ${room.status} • ${aliveCount} VIVI`;

  const handleToggleSiren = async () => {
    setNotice(null);
    if (!sirenEnabled) {
      const unlocked = await unlockSirenAudio();
      if (unlocked) {
        setSirenEnabled(true);
      } else {
        setNotice('Impossibile attivare la Web Audio API su questo dispositivo');
      }
      return;
    }
    setSirenEnabled(false);
  };

  const handleTestAudio = async () => {
    if (isTestingAudio) {
      return;
    }
    setNotice(null);
    setIsTestingAudio(true);
    try {
      const unlocked = await unlockSirenAudio();
      if (unlocked) {
        setSirenEnabled(true);
        await playSynthesizedSiren(1600);
      } else {
        setNotice('Impossibile riprodurre il test audio');
      }
    } finally {
      window.setTimeout(() => {
        setIsTestingAudio(false);
      }, 1600);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-7xl mx-auto px-gutter-lg md:px-gutter-xl py-gutter-lg flex flex-col justify-between gap-gutter-xl">
      <header className="w-full flex flex-wrap items-center justify-between gap-gutter-lg">
        <TaskProgressBar tasks={tasks} variant="hub" />

        <div className="flex items-center gap-gutter-md shrink-0">
          <div className="bg-surface border border-outline rounded-md px-gutter-lg py-gutter-md flex flex-col items-end gap-gutter-xs">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              STANZA
            </span>
            <span className="font-code text-code-otp text-on-background tabular-nums">
              {room.code}
            </span>
          </div>

          <Button variant="secondary" onClick={onExit} className="w-auto">
            <LogOut
              className="w-5 h-5 text-on-surface-variant shrink-0"
              aria-hidden="true"
            />
            <span>ESCI</span>
          </Button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center gap-gutter-lg">
        {syncError && (
          <div
            role="alert"
            className="w-full max-w-xl bg-surface border border-primary rounded p-gutter-md flex items-center gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0"
              aria-hidden="true"
            />
            <span className="font-body text-body-md text-on-surface">
              {syncError}
            </span>
          </div>
        )}

        <div className="w-72 h-72 md:w-80 md:h-80 rounded-full bg-surface border-4 border-primary p-gutter-md flex items-center justify-center">
          <button
            type="button"
            onClick={() =>
              setNotice('Riunione di emergenza disponibile nello Sprint 4')
            }
            className="w-full h-full rounded-full bg-primary hover:bg-primary-hover active:bg-primary-hover text-on-primary border-2 border-outline flex flex-col items-center justify-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-outline-focus"
          >
            <Megaphone className="w-10 h-10 shrink-0" aria-hidden="true" />
            <span className="font-display text-display-lg-mobile md:text-display-lg uppercase">
              EMERGENZA
            </span>
          </button>
        </div>

        {notice && (
          <div
            role="status"
            className="bg-surface border border-outline rounded px-gutter-lg py-gutter-sm"
          >
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              {notice}
            </span>
          </div>
        )}

        {room.status === 'LOBBY' && (
          <section
            className="w-full max-w-3xl bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm"
            aria-label="Giocatori in lobby"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
                GIOCATORI CONNESSI ({players.length})
              </span>
              {isRefreshing && (
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  SINCRONIZZAZIONE
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-gutter-sm">
              {players.map((player) => (
                <span
                  key={player.id}
                  className="min-h-[44px] px-gutter-md rounded border border-outline bg-background text-on-surface font-body text-body-md inline-flex items-center gap-gutter-sm"
                >
                  <span
                    className="w-2 h-2 rounded-full bg-success shrink-0"
                    aria-hidden="true"
                  />
                  <span>{player.name}</span>
                  {player.is_host && (
                    <span className="font-code text-label-sm uppercase text-on-surface-variant">
                      HOST
                    </span>
                  )}
                </span>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="w-full pt-gutter-md border-t border-outline flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex items-center gap-gutter-md">
          <span
            className="w-3 h-3 rounded-full bg-success shrink-0"
            aria-hidden="true"
          />
          <span className="font-display text-display-lg-mobile uppercase text-on-background tabular-nums">
            {statusLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            aria-pressed={sirenEnabled}
            onClick={() => void handleToggleSiren()}
            className={`min-h-[56px] bg-surface hover:bg-surface-container border rounded px-gutter-lg py-gutter-sm flex items-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
              sirenEnabled ? 'border-outline' : 'border-primary'
            }`}
          >
            {sirenEnabled ? (
              <Volume2
                className="w-5 h-5 text-success shrink-0"
                aria-hidden="true"
              />
            ) : (
              <VolumeX
                className="w-5 h-5 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="font-code text-label-lg uppercase text-on-surface">
              {sirenEnabled ? 'AUDIO SIRENA: ATTIVO' : 'ATTIVA AUDIO SIRENA'}
            </span>
          </button>

          <button
            type="button"
            disabled={isTestingAudio}
            onClick={() => void handleTestAudio()}
            className="min-h-[56px] bg-surface hover:bg-surface-container border border-outline rounded px-gutter-md py-gutter-sm font-code text-label-sm uppercase text-on-surface-variant hover:text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
          >
            {isTestingAudio ? 'IN RIPRODUZIONE' : 'Test Audio'}
          </button>

          <div className="min-h-[56px] bg-surface border border-outline rounded px-gutter-lg py-gutter-sm flex items-center gap-gutter-sm">
            <ShieldCheck
              className="w-5 h-5 text-success shrink-0"
              aria-hidden="true"
            />
            <span className="font-code text-label-lg uppercase text-on-surface">
              NESSUN SABOTAGGIO
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

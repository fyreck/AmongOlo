import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { resetRoomToLobby, type RoomSnapshot } from '@/lib/roomService';
import type { Player, Room, Task } from '@/types';

interface EndedPageProps {
  room: Room;
  players: Player[];
  tasks: Task[];
  playerId: string;
  mode: 'PLAYER' | 'HUB';
  onResetToLobby?: (snapshot: RoomSnapshot) => void;
  onExit: () => void;
}

export function EndedPage({
  room,
  players,
  tasks,
  playerId,
  mode,
  onResetToLobby,
  onExit,
}: EndedPageProps) {
  const [isResetting, setIsResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCrewWin = room.winner === 'CREW';
  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost =
    mode === 'PLAYER' &&
    (room.host_id === playerId || Boolean(currentPlayer?.is_host));

  const realTasks = tasks.filter((t) => !t.is_fake);
  const completedTasks = realTasks.filter((t) => t.completed).length;

  const handleBackToLobby = async () => {
    if (!isHost || isResetting || !onResetToLobby) {
      return;
    }
    setError(null);
    setIsResetting(true);
    try {
      const snapshot = await resetRoomToLobby(room.id);
      onResetToLobby(snapshot);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore ritorno alla lobby',
      );
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div
      className={`min-h-screen w-full mx-auto px-page-margin py-gutter-xl flex flex-col justify-between gap-gutter-xl ${
        mode === 'HUB' ? 'max-w-5xl' : 'max-w-md'
      }`}
    >
      <header className="pt-gutter-md flex flex-col items-center text-center gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          STANZA {room.code} • PARTITA TERMINATA
        </span>
        <h1
          className={`font-display uppercase ${
            mode === 'HUB' ? 'text-display-lg' : 'text-display-lg-mobile'
          } ${isCrewWin ? 'text-success' : 'text-primary'}`}
        >
          {isCrewWin ? 'VITTORIA CIVILI' : 'VITTORIA IMPOSTORI'}
        </h1>
        <p className="font-body text-body-md text-on-surface">
          {room.win_reason ?? 'Partita conclusa'}
        </p>
      </header>

      <main className="flex flex-col gap-gutter-lg w-full">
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

        <section className="bg-surface border border-outline rounded-md p-gutter-lg flex items-center justify-between gap-gutter-md">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            TASK COMPLETATE
          </span>
          <span className="font-code text-headline-md text-on-surface tabular-nums">
            {completedTasks} / {realTasks.length}
          </span>
        </section>

        <section className="bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
            RIEPILOGO GIOCATORI
          </h2>
          <div
            className={`grid gap-gutter-sm ${
              mode === 'HUB' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'
            }`}
          >
            {players.map((player) => {
              const isImp = player.role === 'IMPOSTOR';
              return (
                <div
                  key={player.id}
                  className={`bg-background border rounded p-gutter-md flex items-center justify-between gap-gutter-sm ${
                    isImp ? 'border-primary' : 'border-outline'
                  }`}
                >
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-body text-body-md text-on-surface truncate">
                      {player.name}
                    </span>
                    <span className="font-code text-label-sm uppercase text-on-surface-variant">
                      {player.status === 'ALIVE' ? 'IN VITA' : 'ELIMINATO'}
                    </span>
                  </div>
                  <span
                    className={`font-code text-label-sm uppercase shrink-0 ${
                      isImp ? 'text-primary' : 'text-success'
                    }`}
                  >
                    {isImp ? 'IMPOSTORE' : 'CIVILE'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="flex flex-col gap-gutter-sm border-t border-outline pt-gutter-lg">
        {mode === 'HUB' ? (
          <Button variant="secondary" onClick={onExit}>
            CHIUDI HUB
          </Button>
        ) : isHost ? (
          <>
            <Button
              variant="primary"
              disabled={isResetting}
              onClick={() => void handleBackToLobby()}
            >
              {isResetting ? 'RIPRISTINO LOBBY' : 'TORNA ALLA LOBBY'}
            </Button>
            <Button
              variant="secondary"
              disabled={isResetting}
              onClick={onExit}
            >
              ESCI DALLA STANZA
            </Button>
          </>
        ) : (
          <>
            <div className="min-h-[56px] w-full bg-surface border border-outline rounded flex items-center justify-center px-gutter-md">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                IN ATTESA DELL&apos;HOST
              </span>
            </div>
            <Button variant="secondary" onClick={onExit}>
              ESCI DALLA STANZA
            </Button>
          </>
        )}
      </footer>
    </div>
  );
}

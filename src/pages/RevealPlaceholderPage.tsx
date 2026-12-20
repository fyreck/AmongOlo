import { useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { leaveRoom, updateRoomStatus } from '@/lib/roomService';
import type { Player, Room } from '@/types';

interface RevealPlaceholderPageProps {
  room: Room;
  players: Player[];
  playerId: string;
  onRoomChange: (next: Room) => void;
  onLeftRoom: () => void;
}

export function RevealPlaceholderPage({
  room,
  players,
  playerId,
  onRoomChange,
  onLeftRoom,
}: RevealPlaceholderPageProps) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'lobby' | 'leave' | null>(null);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);

  const handleBackToLobby = async () => {
    if (!isHost || busy) {
      return;
    }
    setError(null);
    setBusy('lobby');
    try {
      const updated = await updateRoomStatus(room.id, 'LOBBY');
      onRoomChange(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore ritorno alla lobby',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleLeave = async () => {
    if (busy) {
      return;
    }
    setError(null);
    setBusy('leave');
    try {
      await leaveRoom(room, playerId, players);
      onLeftRoom();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Errore uscita dalla stanza',
      );
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col justify-between gap-section">
      <header className="pt-gutter-md flex flex-col items-center text-center gap-gutter-xs">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          STANZA {room.code}
        </span>
        <h1 className="font-display text-display-lg-mobile text-primary uppercase">
          FASE: {room.status}
        </h1>
      </header>

      <main className="flex flex-col gap-gutter-md w-full">
        <article className="w-full bg-surface border border-primary rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center gap-gutter-sm">
            <ShieldAlert
              className="w-5 h-5 text-primary shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-headline text-headline-md text-on-surface">
              Partita Avviata
            </h2>
          </header>

          <p className="font-code text-label-sm uppercase text-on-surface-variant">
            PARTITA AVVIATA • SCHERMATA RUOLI IN SPRINT 2
          </p>

          <div className="border-t border-outline pt-gutter-md flex items-center justify-between gap-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              GIOCATORI
            </span>
            <span className="font-code text-headline-md text-on-surface tabular-nums">
              {players.length}
            </span>
          </div>
        </article>

        {error && (
          <div
            role="alert"
            className="bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="font-body text-body-md text-on-surface">{error}</span>
          </div>
        )}
      </main>

      <footer className="flex flex-col gap-gutter-sm border-t border-outline pt-gutter-lg">
        {isHost && (
          <Button
            variant="secondary"
            disabled={busy !== null}
            onClick={() => void handleBackToLobby()}
          >
            {busy === 'lobby' ? 'RIPRISTINO LOBBY' : 'TORNA ALLA LOBBY'}
          </Button>
        )}

        <Button
          variant="danger-outline"
          disabled={busy !== null}
          onClick={() => void handleLeave()}
        >
          {busy === 'leave' ? 'USCITA IN CORSO' : 'ESCI DALLA STANZA'}
        </Button>
      </footer>
    </div>
  );
}

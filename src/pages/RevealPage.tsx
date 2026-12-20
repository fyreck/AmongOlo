import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { HostResetButton } from '@/components/game/HostResetButton';
import { Button } from '@/components/ui/Button';
import { beginPlayingRound, type RoomSnapshot } from '@/lib/roomService';
import { REVEAL_DURATION_SECONDS, type Player, type Room } from '@/types';

interface RevealPageProps {
  room: Room;
  players: Player[];
  playerId: string;
  onRoomChange: (next: Room) => void;
  onResetToLobby: (snapshot: RoomSnapshot) => void;
}

function computeInitialRemaining(roundStartedAt: string | null): number {
  if (!roundStartedAt) {
    return REVEAL_DURATION_SECONDS;
  }
  const parsed = Date.parse(roundStartedAt);
  if (Number.isNaN(parsed)) {
    return REVEAL_DURATION_SECONDS;
  }
  const elapsedSec = (Date.now() - parsed) / 1000;
  // Guard against significant device clock skew
  if (elapsedSec < -5 || elapsedSec > 15) {
    return REVEAL_DURATION_SECONDS;
  }
  return Math.max(0, Math.min(REVEAL_DURATION_SECONDS, Math.ceil(REVEAL_DURATION_SECONDS - elapsedSec)));
}

export function RevealPage({
  room,
  players,
  playerId,
  onRoomChange,
  onResetToLobby,
}: RevealPageProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    computeInitialRemaining(room.round_started_at),
  );
  const [error, setError] = useState<string | null>(null);
  const [isAdvancing, setIsAdvancing] = useState(false);

  const autoAdvanceTriggeredRef = useRef(false);
  const endTimeRef = useRef<number>(
    Date.now() + computeInitialRemaining(room.round_started_at) * 1000,
  );

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const isImpostor = currentPlayer?.role === 'IMPOSTOR';

  const partners = players.filter(
    (p) => p.role === 'IMPOSTOR' && p.id !== playerId,
  );

  useEffect(() => {
    const initial = computeInitialRemaining(room.round_started_at);
    endTimeRef.current = Date.now() + initial * 1000;
    setSecondsLeft(initial);
    autoAdvanceTriggeredRef.current = false;
  }, [room.id, room.round_started_at]);

  const handleStartRound = async () => {
    if (!isHost || isAdvancing) {
      return;
    }

    setError(null);
    setIsAdvancing(true);
    try {
      const updated = await beginPlayingRound(room.id);
      onRoomChange(updated);
    } catch (err) {
      autoAdvanceTriggeredRef.current = false;
      setError(err instanceof Error ? err.message : 'Errore avvio round');
    } finally {
      setIsAdvancing(false);
    }
  };

  useEffect(() => {
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((endTimeRef.current - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);

      if (remaining === 0 && isHost && !autoAdvanceTriggeredRef.current) {
        autoAdvanceTriggeredRef.current = true;
        void beginPlayingRound(room.id)
          .then((updated) => onRoomChange(updated))
          .catch((err) => {
            autoAdvanceTriggeredRef.current = false;
            setError(
              err instanceof Error ? err.message : 'Errore avvio round',
            );
          });
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [isHost, onRoomChange, room.id]);

  return (
    <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col justify-between gap-section">
      <header className="pt-gutter-md flex flex-col items-center text-center gap-gutter-xs">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          STANZA {room.code} • IDENTITÀ SEGRETA
        </span>
        <span className="font-code text-display-lg-mobile text-on-background tabular-nums">
          00:{String(secondsLeft).padStart(2, '0')}
        </span>
      </header>

      <main className="flex flex-col gap-gutter-lg w-full">
        <article
          className={`w-full bg-surface border rounded-md p-gutter-xl flex flex-col items-center text-center gap-gutter-lg ${
            isImpostor ? 'border-primary' : 'border-outline'
          }`}
        >
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            IL TUO RUOLO
          </span>

          <h1
            className={`font-display text-display-lg uppercase ${
              isImpostor ? 'text-primary' : 'text-success'
            }`}
          >
            {isImpostor ? 'IMPOSTORE' : 'CIVILE'}
          </h1>

          {isImpostor ? (
            <div className="w-full border-t border-outline pt-gutter-md flex flex-col gap-gutter-sm">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                {partners.length > 1
                  ? 'SOCI IMPOSTORI'
                  : partners.length === 1
                    ? 'SOCIO IMPOSTORE'
                    : 'NESSUN SOCIO'}
              </span>
              {partners.length > 0 ? (
                <div className="flex flex-wrap justify-center gap-gutter-sm">
                  {partners.map((partner) => (
                    <span
                      key={partner.id}
                      className="min-h-[44px] px-gutter-md rounded border border-primary bg-surface-container text-on-surface font-headline text-headline-md inline-flex items-center"
                    >
                      {partner.name}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="font-body text-body-md text-on-surface-variant">
                  Unico impostore nella stanza
                </span>
              )}
            </div>
          ) : (
            <p className="font-body text-body-md text-on-surface-variant border-t border-outline pt-gutter-md w-full">
              Completa tutte le missioni assegnate e individua gli impostori
            </p>
          )}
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
            <span className="font-body text-body-md text-on-surface">
              {error}
            </span>
          </div>
        )}
      </main>

      <footer className="flex flex-col gap-gutter-md border-t border-outline pt-gutter-lg">
        {isHost ? (
          <>
            <Button
              variant="primary"
              disabled={isAdvancing}
              onClick={() => void handleStartRound()}
            >
              {isAdvancing ? 'AVVIO ROUND' : 'INIZIA ROUND'}
            </Button>
            <div className="flex justify-center">
              <HostResetButton
                roomId={room.id}
                onResetComplete={onResetToLobby}
                onError={setError}
              />
            </div>
          </>
        ) : (
          <div className="min-h-[56px] w-full bg-surface border border-outline rounded px-gutter-lg py-gutter-md flex items-center justify-center">
            <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
              AVVIO ROUND TRA {secondsLeft}S
            </span>
          </div>
        )}
      </footer>
    </div>
  );
}

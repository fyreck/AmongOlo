import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { toggleSabotageDefuser } from '@/lib/roomService';
import type { Player, Room } from '@/types';

interface SabotageBannerProps {
  room: Room;
  players: Player[];
  playerId: string;
  canDefuse: boolean;
  remainingSeconds: number;
  onRoomUpdated: (room: Room) => void;
  onError?: (message: string) => void;
}

export function SabotageBanner({
  room,
  players,
  playerId,
  canDefuse,
  remainingSeconds,
  onRoomUpdated,
  onError,
}: SabotageBannerProps) {
  const [busy, setBusy] = useState(false);

  const aliveCrewIds = new Set(
    players
      .filter((p) => p.role === 'CREW' && p.status === 'ALIVE')
      .map((p) => p.id),
  );
  const validDefusers = room.sabotage_defusers.filter((id) =>
    aliveCrewIds.has(id),
  );
  const defuserCount = validDefusers.length;
  const isUserDefusing = validDefusers.includes(playerId);

  const handleToggle = async () => {
    if (!canDefuse || busy) {
      return;
    }

    setBusy(true);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(50);
    }
    try {
      const updated = await toggleSabotageDefuser(room.id, playerId);
      onRoomUpdated(updated);
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : 'Errore disinnesco sabotaggio',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="alert"
      className="w-full bg-surface border-2 border-primary rounded-md p-gutter-md flex flex-col gap-gutter-sm"
    >
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <AlertTriangle
            className="w-5 h-5 text-primary shrink-0"
            aria-hidden="true"
          />
          <span className="font-code text-label-sm uppercase text-primary truncate">
            SABOTAGGIO IN CORSO
          </span>
        </div>
        <span className="font-display text-headline-md text-primary tabular-nums shrink-0">
          00:{String(remainingSeconds).padStart(2, '0')}
        </span>
      </div>

      {canDefuse ? (
        <button
          type="button"
          disabled={busy}
          aria-pressed={isUserDefusing}
          onClick={() => void handleToggle()}
          className={`min-h-[56px] w-full rounded border px-gutter-md py-gutter-sm font-label text-label-lg uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 ${
            isUserDefusing
              ? 'bg-primary hover:bg-primary-hover border-primary text-on-primary'
              : 'bg-surface-container hover:bg-background border-primary text-on-surface'
          }`}
        >
          {isUserDefusing
            ? `PRONTO • DISINNESCA (${defuserCount}/2)`
            : `DISINNESCA (${defuserCount}/2)`}
        </button>
      ) : (
        <div className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
          DISINNESCHI ATTIVI: {defuserCount} / 2
        </div>
      )}
    </div>
  );
}

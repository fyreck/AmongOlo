import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { haptics } from '@/lib/haptics';
import { toggleSabotageDefuser } from '@/lib/roomService';
import {
  SABOTAGE_REQUIRED_PHONE_DEFUSERS,
  type Player,
  type Room,
} from '@/types';

interface SabotageBannerProps {
  room: Room;
  players: Player[];
  playerId: string;
  canDefuse: boolean;
  remainingSeconds: number;
  onRoomUpdated: (room: Room) => void;
  onError?: (message: string) => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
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
  const displayedPhoneCount = Math.min(
    defuserCount,
    SABOTAGE_REQUIRED_PHONE_DEFUSERS,
  );
  const phonesReady = defuserCount >= SABOTAGE_REQUIRED_PHONE_DEFUSERS;
  const hubDefused = room.sabotage_hub_defused;
  const isUserDefusing = validDefusers.includes(playerId);

  const handleToggle = async () => {
    if (!canDefuse || busy) {
      return;
    }

    setBusy(true);
    haptics.sabotageDefuseToggle();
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
          {formatTimer(remainingSeconds)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-gutter-sm">
        <div
          className={`bg-background border rounded px-gutter-sm py-gutter-xs flex items-center justify-between gap-gutter-xs ${
            phonesReady ? 'border-success' : 'border-outline'
          }`}
        >
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            TELEFONI
          </span>
          <span
            className={`font-code text-label-lg tabular-nums ${
              phonesReady ? 'text-success' : 'text-on-surface'
            }`}
          >
            {displayedPhoneCount}/{SABOTAGE_REQUIRED_PHONE_DEFUSERS}
          </span>
        </div>

        <div
          className={`bg-background border rounded px-gutter-sm py-gutter-xs flex items-center justify-between gap-gutter-xs ${
            hubDefused ? 'border-success' : 'border-outline'
          }`}
        >
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            HUB TAVOLO
          </span>
          <span
            className={`font-code text-label-lg tabular-nums ${
              hubDefused ? 'text-success' : 'text-on-surface'
            }`}
          >
            {hubDefused ? '1/1' : '0/1'}
          </span>
        </div>
      </div>

      {canDefuse ? (
        <button
          type="button"
          disabled={busy}
          aria-pressed={isUserDefusing}
          onClick={() => void handleToggle()}
          className={`min-h-[56px] w-full rounded border px-gutter-md py-gutter-sm font-label text-label-lg uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 ${
            isUserDefusing
              ? 'bg-success hover:bg-success border-success text-on-success'
              : 'bg-surface-container hover:bg-background border-primary text-on-surface'
          }`}
        >
          {isUserDefusing && phonesReady && !hubDefused
            ? 'TELEFONI OK • MANCA HUB'
            : isUserDefusing
              ? `PRONTO • TELEFONI (${displayedPhoneCount}/${SABOTAGE_REQUIRED_PHONE_DEFUSERS})`
              : `DISINNESCA DA TELEFONO (${displayedPhoneCount}/${SABOTAGE_REQUIRED_PHONE_DEFUSERS})`}
        </button>
      ) : (
        <div className="font-code text-label-sm uppercase text-on-surface-variant">
          SERVONO 2 TELEFONI + 1 HUB
        </div>
      )}
    </div>
  );
}

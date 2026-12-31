import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { computeRoomAlibiCodes, getOwnAlibiCode } from '@/lib/alibiCodes';
import { haptics } from '@/lib/haptics';
import type { Player, Room } from '@/types';

interface AlibiCodeBadgeProps {
  room: Room;
  players: Player[];
  playerId: string;
}

const REVEAL_DURATION_MS = 15_000;

export function AlibiCodeBadge({ room, players, playerId }: AlibiCodeBadgeProps) {
  const [revealed, setRevealed] = useState(false);
  const timerRef = useRef<number | null>(null);

  const ownCode = useMemo(() => {
    const entries = computeRoomAlibiCodes(
      room.id,
      room.round_started_at ?? room.created_at,
      players,
    );
    return getOwnAlibiCode(entries, playerId);
  }, [playerId, players, room.created_at, room.id, room.round_started_at]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!ownCode) {
    return null;
  }

  const handleToggle = () => {
    haptics.tap();
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setRevealed((prev) => {
      const next = !prev;
      if (next) {
        timerRef.current = window.setTimeout(() => {
          setRevealed(false);
          timerRef.current = null;
        }, REVEAL_DURATION_MS);
      }
      return next;
    });
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={revealed}
      aria-label={revealed ? 'Nascondi codice alibi' : 'Mostra codice alibi'}
      className={`min-h-[44px] px-gutter-md rounded border font-code text-label-sm uppercase inline-flex items-center gap-gutter-xs shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
        revealed
          ? 'bg-surface-container border-outline-focus text-on-background'
          : 'bg-surface hover:bg-surface-container border-outline text-on-surface-variant'
      }`}
    >
      {revealed ? (
        <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      ) : (
        <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
      )}
      <span className="tabular-nums">
        {revealed ? `ALIBI ${ownCode}` : 'ALIBI ••••'}
      </span>
    </button>
  );
}

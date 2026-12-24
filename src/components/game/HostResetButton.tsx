import { useEffect, useRef, useState } from 'react';
import { haptics } from '@/lib/haptics';
import { resetRoomToLobby, type RoomSnapshot } from '@/lib/roomService';

interface HostResetButtonProps {
  roomId: string;
  onResetComplete: (snapshot: RoomSnapshot) => void;
  onError?: (message: string) => void;
}

const CONFIRM_WINDOW_MS = 4000;

export function HostResetButton({
  roomId,
  onResetComplete,
  onError,
}: HostResetButtonProps) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = async () => {
    if (busy) {
      return;
    }

    if (!armed) {
      setArmed(true);
      haptics.arm();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setArmed(false);
      }, CONFIRM_WINDOW_MS);
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setArmed(false);
    haptics.confirm();
    setBusy(true);
    try {
      const snapshot = await resetRoomToLobby(roomId);
      onResetComplete(snapshot);
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : 'Errore ritorno alla lobby',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleClick()}
      className={`min-h-[44px] rounded border px-gutter-md py-1.5 font-code text-label-sm uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 ${
        armed
          ? 'bg-surface-container border-primary text-primary'
          : 'bg-surface hover:bg-surface-container border-outline text-on-surface-variant hover:text-on-surface'
      }`}
    >
      {busy
        ? 'RESET IN CORSO'
        : armed
          ? 'CONFERMA RESET'
          : 'TERMINA E TORNA ALLA LOBBY'}
    </button>
  );
}

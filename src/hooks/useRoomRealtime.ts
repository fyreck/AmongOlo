import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRoomSnapshot, normalizeRoom } from '@/lib/roomService';
import { supabase } from '@/lib/supabase';
import type { Player, Room, SessionMode } from '@/types';

interface UseRoomRealtimeParams {
  roomCode: string | null;
  playerId: string;
  mode: SessionMode;
  initialRoom: Room | null;
  initialPlayers: Player[];
  onRoomClosed: (message: string) => void;
  onKicked: () => void;
}

interface UseRoomRealtimeResult {
  room: Room | null;
  players: Player[];
  isRefreshing: boolean;
  syncError: string | null;
  setRoom: React.Dispatch<React.SetStateAction<Room | null>>;
  setPlayers: React.Dispatch<React.SetStateAction<Player[]>>;
  refreshSnapshot: () => Promise<void>;
}

function sortPlayersByJoinTime(list: Player[]): Player[] {
  return [...list].sort((a, b) => {
    const timeA = Date.parse(a.created_at);
    const timeB = Date.parse(b.created_at);
    if (Number.isNaN(timeA) || Number.isNaN(timeB)) {
      return a.id.localeCompare(b.id);
    }
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    return a.id.localeCompare(b.id);
  });
}

export function useRoomRealtime({
  roomCode,
  playerId,
  mode,
  initialRoom,
  initialPlayers,
  onRoomClosed,
  onKicked,
}: UseRoomRealtimeParams): UseRoomRealtimeResult {
  const [room, setRoom] = useState<Room | null>(initialRoom);
  const [players, setPlayers] = useState<Player[]>(() =>
    sortPlayersByJoinTime(initialPlayers),
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const onRoomClosedRef = useRef(onRoomClosed);
  const onKickedRef = useRef(onKicked);
  const channelStatusRef = useRef<string>('CLOSED');
  const mountedRef = useRef(true);
  const refreshingRef = useRef(false);

  onRoomClosedRef.current = onRoomClosed;
  onKickedRef.current = onKicked;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setRoom(initialRoom);
    setPlayers(sortPlayersByJoinTime(initialPlayers));
    setSyncError(null);
  }, [initialRoom, initialPlayers]);

  const refreshSnapshot = useCallback(async () => {
    if (!roomCode || !supabase || refreshingRef.current) {
      return;
    }

    refreshingRef.current = true;
    if (mountedRef.current) {
      setIsRefreshing(true);
    }

    try {
      const snapshot = await fetchRoomSnapshot(roomCode);
      if (!mountedRef.current) {
        return;
      }

      if (!snapshot) {
        onRoomClosedRef.current('La stanza è stata chiusa');
        return;
      }

      if (mode === 'PLAYER' && !snapshot.players.some((p) => p.id === playerId)) {
        onKickedRef.current();
        return;
      }

      setRoom(snapshot.room);
      setPlayers(sortPlayersByJoinTime(snapshot.players));
      setSyncError(null);
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Errore di sincronizzazione';
      setSyncError(message);
    } finally {
      refreshingRef.current = false;
      if (mountedRef.current) {
        setIsRefreshing(false);
      }
    }
  }, [mode, playerId, roomCode]);

  const roomId = room?.id ?? null;

  useEffect(() => {
    const client = supabase;
    if (!client || !roomId) {
      return;
    }

    channelStatusRef.current = 'JOINING';
    const channel = client
      .channel(`blackout-room-${roomId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${roomId}`,
        },
        (payload) => {
          if (!mountedRef.current) {
            return;
          }

          if (payload.eventType === 'DELETE') {
            onRoomClosedRef.current('La stanza è stata chiusa');
            return;
          }

          const updated = payload.new as Room | undefined;
          if (updated && updated.id) {
            setRoom(normalizeRoom(updated));
            setSyncError(null);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'players',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          if (!mountedRef.current) {
            return;
          }

          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as Partial<Player> | null)?.id;
            if (!deletedId) {
              void refreshSnapshot();
              return;
            }

            if (mode === 'PLAYER' && deletedId === playerId) {
              onKickedRef.current();
              return;
            }

            setPlayers((prev) => prev.filter((p) => p.id !== deletedId));
            return;
          }

          const record = payload.new as Player | undefined;
          if (!record || !record.id) {
            return;
          }

          setPlayers((prev) => {
            const exists = prev.some((p) => p.id === record.id);
            const next = exists
              ? prev.map((p) => (p.id === record.id ? record : p))
              : [...prev, record];
            return sortPlayersByJoinTime(next);
          });
        },
      )
      .subscribe((status) => {
        channelStatusRef.current = status;
        if (status === 'SUBSCRIBED') {
          setSyncError(null);
        }
      });

    return () => {
      channelStatusRef.current = 'CLOSED';
      void client.removeChannel(channel);
    };
  }, [mode, playerId, reconnectNonce, refreshSnapshot, roomId]);

  useEffect(() => {
    if (!roomCode) {
      return;
    }

    const handleResume = () => {
      void refreshSnapshot();
      if (channelStatusRef.current !== 'SUBSCRIBED') {
        setReconnectNonce((n) => n + 1);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResume();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleResume);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleResume);
    };
  }, [refreshSnapshot, roomCode]);

  return {
    room,
    players,
    isRefreshing,
    syncError,
    setRoom,
    setPlayers,
    refreshSnapshot,
  };
}

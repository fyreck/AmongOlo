import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRoomSnapshot, normalizeRoom } from '@/lib/roomService';
import { supabase } from '@/lib/supabase';
import type { Player, Room, SessionMode, Task } from '@/types';

interface UseRoomRealtimeParams {
  roomCode: string | null;
  playerId: string;
  mode: SessionMode;
  initialRoom: Room | null;
  initialPlayers: Player[];
  initialTasks: Task[];
  onRoomClosed: (message: string) => void;
  onKicked: () => void;
}

interface UseRoomRealtimeResult {
  room: Room | null;
  players: Player[];
  tasks: Task[];
  isRefreshing: boolean;
  syncError: string | null;
  setRoom: React.Dispatch<React.SetStateAction<Room | null>>;
  setPlayers: React.Dispatch<React.SetStateAction<Player[]>>;
  setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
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

function sortTasksById(list: Task[]): Task[] {
  return [...list].sort((a, b) => a.id.localeCompare(b.id));
}

export function useRoomRealtime({
  roomCode,
  playerId,
  mode,
  initialRoom,
  initialPlayers,
  initialTasks,
  onRoomClosed,
  onKicked,
}: UseRoomRealtimeParams): UseRoomRealtimeResult {
  const [room, setRoom] = useState<Room | null>(initialRoom);
  const [players, setPlayers] = useState<Player[]>(() =>
    sortPlayersByJoinTime(initialPlayers),
  );
  const [tasks, setTasks] = useState<Task[]>(() => sortTasksById(initialTasks));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const onRoomClosedRef = useRef(onRoomClosed);
  const onKickedRef = useRef(onKicked);
  const channelStatusRef = useRef<string>('CLOSED');
  const mountedRef = useRef(true);
  const refreshingRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const lastRoomStatusRef = useRef<string | null>(initialRoom?.status ?? null);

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
    setTasks(sortTasksById(initialTasks));
    setSyncError(null);
    lastRoomStatusRef.current = initialRoom?.status ?? null;
  }, [initialRoom, initialPlayers, initialTasks]);

  const refreshSnapshot = useCallback(async () => {
    if (!roomCode || !supabase) {
      return;
    }

    if (refreshingRef.current) {
      pendingRefreshRef.current = true;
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

      lastRoomStatusRef.current = snapshot.room.status;
      setRoom(snapshot.room);
      setPlayers(sortPlayersByJoinTime(snapshot.players));
      setTasks(sortTasksById(snapshot.tasks));
      setSyncError(null);
    } catch (err) {
      console.error('[AmongOlo:Realtime] Errore refresh snapshot:', err);
      if (!mountedRef.current) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Errore di sincronizzazione';
      setSyncError(message);
    } finally {
      refreshingRef.current = false;
      if (pendingRefreshRef.current && mountedRef.current) {
        pendingRefreshRef.current = false;
        void refreshSnapshot();
      } else if (mountedRef.current) {
        setIsRefreshing(false);
      }
    }
  }, [mode, playerId, roomCode]);

  const roomId = room?.id ?? null;
  const roomStatus = room?.status ?? null;

  useEffect(() => {
    if (!roomId || (roomStatus !== 'REVEAL' && roomStatus !== 'PLAYING')) {
      return;
    }
    void refreshSnapshot();
  }, [refreshSnapshot, roomId, roomStatus]);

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
            const normalized = normalizeRoom(updated);
            const statusChanged =
              lastRoomStatusRef.current !== null &&
              lastRoomStatusRef.current !== normalized.status;
            lastRoomStatusRef.current = normalized.status;
            setRoom(normalized);
            setSyncError(null);

            if (statusChanged) {
              void refreshSnapshot();
            }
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
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tasks',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          if (!mountedRef.current) {
            return;
          }

          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as Partial<Task> | null)?.id;
            if (!deletedId) {
              void refreshSnapshot();
              return;
            }
            setTasks((prev) => prev.filter((t) => t.id !== deletedId));
            return;
          }

          const record = payload.new as Task | undefined;
          if (!record || !record.id) {
            return;
          }

          setTasks((prev) => {
            const exists = prev.some((t) => t.id === record.id);
            const next = exists
              ? prev.map((t) => (t.id === record.id ? record : t))
              : [...prev, record];
            return sortTasksById(next);
          });
        },
      )
      .subscribe((status) => {
        channelStatusRef.current = status;
        if (status === 'SUBSCRIBED') {
          setSyncError(null);
          void refreshSnapshot();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('[AmongOlo:Realtime] Stato canale:', status);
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
    tasks,
    isRefreshing,
    syncError,
    setRoom,
    setPlayers,
    setTasks,
    refreshSnapshot,
  };
}

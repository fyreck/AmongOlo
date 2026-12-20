import { useCallback, useEffect, useState } from 'react';
import { HostResetButton } from '@/components/game/HostResetButton';
import { useRoomRealtime } from '@/hooks/useRoomRealtime';
import { useWakeLock } from '@/hooks/useWakeLock';
import { fetchRoomSnapshot, type RoomSnapshot } from '@/lib/roomService';
import {
  clearRoomSession,
  getOrCreatePlayerId,
  getStoredSession,
  saveRoomSession,
} from '@/lib/storage';
import { isSupabaseConfigured } from '@/lib/supabase';
import { CrewGameplayPage } from '@/pages/CrewGameplayPage';
import { HomePage } from '@/pages/HomePage';
import { HubPage } from '@/pages/HubPage';
import { ImpostorGameplayPage } from '@/pages/ImpostorGameplayPage';
import { LobbyPage } from '@/pages/LobbyPage';
import { RevealPage } from '@/pages/RevealPage';
import type { Player, SessionMode, Task } from '@/types';

interface ActiveSession {
  roomCode: string;
  mode: SessionMode;
  snapshot: RoomSnapshot;
}

interface ActiveRoomViewProps {
  playerId: string;
  session: ActiveSession;
  onExit: (notice?: string) => void;
}

function ActiveRoomView({ playerId, session, onExit }: ActiveRoomViewProps) {
  const handleRoomClosed = useCallback(
    (message: string) => {
      onExit(message);
    },
    [onExit],
  );

  const handleKicked = useCallback(() => {
    onExit('Sei stato rimosso dalla stanza');
  }, [onExit]);

  const {
    room,
    players,
    tasks,
    isRefreshing,
    syncError,
    setRoom,
    setPlayers,
    setTasks,
  } = useRoomRealtime({
    roomCode: session.roomCode,
    playerId,
    mode: session.mode,
    initialRoom: session.snapshot.room,
    initialPlayers: session.snapshot.players,
    initialTasks: session.snapshot.tasks,
    onRoomClosed: handleRoomClosed,
    onKicked: handleKicked,
  });

  const keepScreenAwake = room?.status === 'REVEAL' || room?.status === 'PLAYING';
  useWakeLock(keepScreenAwake);

  const applySnapshot = useCallback(
    (snapshot: RoomSnapshot) => {
      setRoom(snapshot.room);
      setPlayers(snapshot.players);
      setTasks(snapshot.tasks);
    },
    [setPlayers, setRoom, setTasks],
  );

  const handleTaskUpdated = useCallback(
    (updated: Task) => {
      setTasks((prev) =>
        prev.map((task) => (task.id === updated.id ? updated : task)),
      );
    },
    [setTasks],
  );

  const handlePlayerUpdated = useCallback(
    (updated: Player) => {
      setPlayers((prev) =>
        prev.map((player) => (player.id === updated.id ? updated : player)),
      );
    },
    [setPlayers],
  );

  if (!room) {
    return (
      <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col items-center justify-center gap-gutter-sm text-center">
        <span className="font-display text-display-lg-mobile text-on-background">
          BLACKOUT
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          SINCRONIZZAZIONE STANZA
        </span>
      </div>
    );
  }

  if (session.mode === 'HUB') {
    return (
      <HubPage
        room={room}
        players={players}
        tasks={tasks}
        isRefreshing={isRefreshing}
        syncError={syncError}
        onExit={() => onExit()}
      />
    );
  }

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);

  if (room.status === 'LOBBY') {
    return (
      <LobbyPage
        room={room}
        players={players}
        playerId={playerId}
        isRefreshing={isRefreshing}
        syncError={syncError}
        onRoomChange={(next) => setRoom(next)}
        onPlayersChange={(next) => setPlayers(next)}
        onSnapshotChange={applySnapshot}
        onLeftRoom={() => onExit()}
      />
    );
  }

  if (room.status === 'REVEAL') {
    return (
      <RevealPage
        room={room}
        players={players}
        playerId={playerId}
        onRoomChange={(next) => setRoom(next)}
        onResetToLobby={applySnapshot}
      />
    );
  }

  if (room.status === 'PLAYING') {
    if (currentPlayer?.role === 'IMPOSTOR') {
      return (
        <ImpostorGameplayPage
          room={room}
          players={players}
          tasks={tasks}
          playerId={playerId}
          onTaskUpdated={handleTaskUpdated}
          onPlayerUpdated={handlePlayerUpdated}
          onResetToLobby={applySnapshot}
        />
      );
    }

    return (
      <CrewGameplayPage
        room={room}
        players={players}
        tasks={tasks}
        playerId={playerId}
        onTaskUpdated={handleTaskUpdated}
        onPlayerUpdated={handlePlayerUpdated}
        onResetToLobby={applySnapshot}
      />
    );
  }

  return (
    <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col items-center justify-center gap-gutter-md text-center">
      <span className="font-code text-label-sm uppercase text-on-surface-variant">
        STANZA {room.code}
      </span>
      <h1 className="font-display text-display-lg-mobile uppercase text-primary">
        FASE {room.status}
      </h1>
      <p className="font-code text-label-sm uppercase text-on-surface-variant">
        DISPONIBILE NEI PROSSIMI SPRINT
      </p>
      {isHost && (
        <div className="pt-gutter-md">
          <HostResetButton
            roomId={room.id}
            onResetComplete={applySnapshot}
          />
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [nickname, setNickname] = useState<string>(
    () => getStoredSession().nickname,
  );
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isRestoring, setIsRestoring] = useState<boolean>(() => {
    const stored = getStoredSession();
    return Boolean(stored.roomCode && isSupabaseConfigured);
  });
  const [homeNotice, setHomeNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const stored = getStoredSession();

    if (!stored.roomCode || !isSupabaseConfigured) {
      setIsRestoring(false);
      return () => {
        active = false;
      };
    }

    const restore = async () => {
      try {
        const snapshot = await fetchRoomSnapshot(stored.roomCode!);
        if (!active) {
          return;
        }

        if (!snapshot) {
          clearRoomSession();
          setHomeNotice('La stanza salvata non è più disponibile');
          return;
        }

        if (stored.mode === 'HUB') {
          setSession({
            roomCode: snapshot.room.code,
            mode: 'HUB',
            snapshot,
          });
          return;
        }

        const stillInRoom = snapshot.players.some(
          (p) => p.id === stored.playerId,
        );
        if (!stillInRoom) {
          clearRoomSession();
          setHomeNotice('Non sei più presente nella stanza salvata');
          return;
        }

        setSession({
          roomCode: snapshot.room.code,
          mode: 'PLAYER',
          snapshot,
        });
      } catch {
        if (!active) {
          return;
        }
        clearRoomSession();
        setHomeNotice('Impossibile riconnettersi alla stanza salvata');
      } finally {
        if (active) {
          setIsRestoring(false);
        }
      }
    };

    void restore();

    return () => {
      active = false;
    };
  }, []);

  const handleSessionReady = useCallback(
    (snapshot: RoomSnapshot, mode: SessionMode, nextNickname?: string) => {
      saveRoomSession({
        roomCode: snapshot.room.code,
        nickname: nextNickname,
        mode,
      });
      if (typeof nextNickname === 'string') {
        setNickname(nextNickname);
      }
      setHomeNotice(null);
      setSession({
        roomCode: snapshot.room.code,
        mode,
        snapshot,
      });
    },
    [],
  );

  const handleExitSession = useCallback((notice?: string) => {
    clearRoomSession();
    setSession(null);
    setHomeNotice(notice ?? null);
  }, []);

  if (isRestoring) {
    return (
      <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col items-center justify-center gap-gutter-sm text-center">
        <span className="font-display text-display-lg-mobile text-on-background">
          BLACKOUT
        </span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          SINCRONIZZAZIONE STANZA
        </span>
      </div>
    );
  }

  if (session) {
    return (
      <ActiveRoomView
        key={`${session.roomCode}-${session.mode}`}
        playerId={playerId}
        session={session}
        onExit={handleExitSession}
      />
    );
  }

  return (
    <HomePage
      playerId={playerId}
      initialNickname={nickname}
      notice={homeNotice}
      onDismissNotice={() => setHomeNotice(null)}
      onSessionReady={handleSessionReady}
    />
  );
}

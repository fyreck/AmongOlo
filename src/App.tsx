import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoomRealtime } from '@/hooks/useRoomRealtime';
import { useWakeLock } from '@/hooks/useWakeLock';
import { evaluateVictory } from '@/lib/gameRules';
import {
  checkAndApplyVictory,
  endMatchBySabotage,
  fetchRoomSnapshot,
  type RoomSnapshot,
} from '@/lib/roomService';
import {
  clearRoomSession,
  getOrCreatePlayerId,
  getStoredSession,
  saveRoomSession,
} from '@/lib/storage';
import { isSupabaseConfigured } from '@/lib/supabase';
import { CrewGameplayPage } from '@/pages/CrewGameplayPage';
import { EndedPage } from '@/pages/EndedPage';
import { HomePage } from '@/pages/HomePage';
import { HubPage } from '@/pages/HubPage';
import { ImpostorGameplayPage } from '@/pages/ImpostorGameplayPage';
import { LobbyPage } from '@/pages/LobbyPage';
import { MeetingPage } from '@/pages/MeetingPage';
import { MeetingResultPage } from '@/pages/MeetingResultPage';
import { RevealPage } from '@/pages/RevealPage';
import type { Player, Room, SessionMode, Task, Vote } from '@/types';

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
    votes,
    isRefreshing,
    syncError,
    setRoom,
    setPlayers,
    setTasks,
    setVotes,
  } = useRoomRealtime({
    roomCode: session.roomCode,
    playerId,
    mode: session.mode,
    initialRoom: session.snapshot.room,
    initialPlayers: session.snapshot.players,
    initialTasks: session.snapshot.tasks,
    initialVotes: session.snapshot.votes,
    onRoomClosed: handleRoomClosed,
    onKicked: handleKicked,
  });

  const lastVibratedMeetingRef = useRef<number>(
    session.snapshot.room.status === 'MEETING'
      ? session.snapshot.room.meeting_count
      : 0,
  );
  const sabotageEndTriggeredRef = useRef<string | null>(null);
  const victoryCheckKeyRef = useRef<string | null>(null);

  const keepScreenAwake =
    room?.status === 'REVEAL' ||
    room?.status === 'PLAYING' ||
    room?.status === 'MEETING' ||
    room?.status === 'VOTING';
  useWakeLock(keepScreenAwake);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost =
    session.mode === 'PLAYER' &&
    room !== null &&
    (room.host_id === playerId || Boolean(currentPlayer?.is_host));

  const applySnapshot = useCallback(
    (snapshot: RoomSnapshot) => {
      setRoom(snapshot.room);
      setPlayers(snapshot.players);
      setTasks(snapshot.tasks);
      setVotes(snapshot.votes);
    },
    [setPlayers, setRoom, setTasks, setVotes],
  );

  const handleRoomUpdated = useCallback(
    (updated: Room) => {
      setRoom(updated);
    },
    [setRoom],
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

  const handleVoteCast = useCallback(
    (vote: Vote) => {
      setVotes((prev) => {
        const exists = prev.some((v) => v.id === vote.id);
        return exists
          ? prev.map((v) => (v.id === vote.id ? vote : v))
          : [...prev, vote];
      });
    },
    [setVotes],
  );

  // Vibrate phones when a meeting starts
  useEffect(() => {
    if (
      session.mode === 'PLAYER' &&
      room?.status === 'MEETING' &&
      room.meeting_count > lastVibratedMeetingRef.current
    ) {
      lastVibratedMeetingRef.current = room.meeting_count;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([400, 150, 400]);
      }
    }
  }, [room?.meeting_count, room?.status, session.mode]);

  // Rhythmic vibration on phones during active sabotage
  const isSabotageActive =
    room?.status === 'PLAYING' && Boolean(room.sabotage_ends_at);
  useEffect(() => {
    if (session.mode !== 'PLAYER' || !isSabotageActive) {
      return;
    }

    const pulse = () => {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([200, 150, 200]);
      }
    };

    pulse();
    const intervalId = window.setInterval(pulse, 2500);
    return () => window.clearInterval(intervalId);
  }, [isSabotageActive, session.mode]);

  // End match automatically if sabotage timer expires
  useEffect(() => {
    if (!room || room.status !== 'PLAYING' || !room.sabotage_ends_at) {
      sabotageEndTriggeredRef.current = null;
      return;
    }

    const endsMs = Date.parse(room.sabotage_ends_at);
    if (Number.isNaN(endsMs)) {
      return;
    }

    const key = `${room.id}:${room.sabotage_ends_at}`;
    const delayMs = isHost ? 0 : 1500;
    const waitMs = Math.max(0, endsMs + delayMs - Date.now());

    const timerId = window.setTimeout(() => {
      if (sabotageEndTriggeredRef.current === key) {
        return;
      }
      sabotageEndTriggeredRef.current = key;
      void endMatchBySabotage(room.id)
        .then((ended) => {
          if (ended) {
            setRoom(ended);
          }
        })
        .catch(() => {
          sabotageEndTriggeredRef.current = null;
        });
    }, waitMs);

    return () => window.clearTimeout(timerId);
  }, [isHost, room, setRoom]);

  // Host safety-net victory check during PLAYING
  useEffect(() => {
    if (!isHost || !room || room.status !== 'PLAYING') {
      victoryCheckKeyRef.current = null;
      return;
    }

    const victory = evaluateVictory(players, tasks);
    if (!victory) {
      victoryCheckKeyRef.current = null;
      return;
    }

    const key = `${room.id}:${room.round_started_at ?? ''}:${victory.winner}:${victory.reason}`;
    if (victoryCheckKeyRef.current === key) {
      return;
    }

    victoryCheckKeyRef.current = key;
    void checkAndApplyVictory(room.id)
      .then((ended) => {
        if (ended) {
          setRoom(ended);
        }
      })
      .catch(() => {
        victoryCheckKeyRef.current = null;
      });
  }, [isHost, players, room, setRoom, tasks]);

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
        votes={votes}
        isRefreshing={isRefreshing}
        syncError={syncError}
        onSnapshotChange={applySnapshot}
        onExit={() => onExit()}
      />
    );
  }

  if (room.status === 'LOBBY') {
    return (
      <LobbyPage
        room={room}
        players={players}
        playerId={playerId}
        isRefreshing={isRefreshing}
        syncError={syncError}
        onRoomChange={handleRoomUpdated}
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
        onRoomChange={handleRoomUpdated}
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
          onRoomUpdated={handleRoomUpdated}
          onTaskUpdated={handleTaskUpdated}
          onPlayerUpdated={handlePlayerUpdated}
          onSnapshotChange={applySnapshot}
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
        onRoomUpdated={handleRoomUpdated}
        onTaskUpdated={handleTaskUpdated}
        onPlayerUpdated={handlePlayerUpdated}
        onSnapshotChange={applySnapshot}
        onResetToLobby={applySnapshot}
      />
    );
  }

  if (room.status === 'MEETING') {
    return (
      <MeetingPage
        room={room}
        players={players}
        votes={votes}
        playerId={playerId}
        onRoomUpdated={handleRoomUpdated}
        onVoteCast={handleVoteCast}
        onResetToLobby={applySnapshot}
      />
    );
  }

  if (room.status === 'VOTING') {
    return (
      <MeetingResultPage
        room={room}
        players={players}
        votes={votes}
        playerId={playerId}
        onRoomUpdated={handleRoomUpdated}
        onResetToLobby={applySnapshot}
      />
    );
  }

  return (
    <EndedPage
      room={room}
      players={players}
      tasks={tasks}
      playerId={playerId}
      mode="PLAYER"
      onResetToLobby={applySnapshot}
      onExit={() => onExit()}
    />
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

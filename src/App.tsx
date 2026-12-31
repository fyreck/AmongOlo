import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoomRealtime } from '@/hooks/useRoomRealtime';
import { useWakeLock } from '@/hooks/useWakeLock';
import { evaluateVictory } from '@/lib/gameRules';
import { haptics } from '@/lib/haptics';
import {
  clearInviteCodeFromUrl,
  getInviteCodeFromUrl,
} from '@/lib/inviteLink';
import {
  checkAndApplyVictory,
  endMatchBySabotage,
  fetchRoomSnapshot,
  joinRoomAsPlayer,
  leaveHub,
  type RoomSnapshot,
} from '@/lib/roomService';
import {
  clearRoomSession,
  getStoredSession,
  saveRoomSession,
} from '@/lib/storage';
import {
  ensureAnonymousSession,
  isSupabaseConfigured,
  supabase,
} from '@/lib/supabase';
import { CrewGameplayPage } from '@/pages/CrewGameplayPage';
import { EndedPage } from '@/pages/EndedPage';
import { HomePage } from '@/pages/HomePage';
import { HubPage } from '@/pages/HubPage';
import { ImpostorGameplayPage } from '@/pages/ImpostorGameplayPage';
import { LobbyPage } from '@/pages/LobbyPage';
import { MeetingPage } from '@/pages/MeetingPage';
import { MeetingResultPage } from '@/pages/MeetingResultPage';
import { MinigameTestPage } from '@/pages/MinigameTestPage';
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
    if (session.mode === 'PLAYER') {
      haptics.error();
    }
    onExit('Sei stato rimosso dalla stanza');
  }, [onExit, session.mode]);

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
  const prevStatusRef = useRef<Room['status']>(session.snapshot.room.status);
  const prevSabotageActiveRef = useRef<boolean>(
    session.snapshot.room.status === 'PLAYING' &&
      Boolean(session.snapshot.room.sabotage_ends_at),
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
  const isPlayerAlive = currentPlayer?.status === 'ALIVE';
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
      haptics.meetingStart();
    }
  }, [room?.meeting_count, room?.status, session.mode]);

  // Phase transition haptics (round start & victory/defeat)
  useEffect(() => {
    if (session.mode !== 'PLAYER' || !room) {
      return;
    }

    const prevStatus = prevStatusRef.current;
    prevStatusRef.current = room.status;

    if (prevStatus === 'REVEAL' && room.status === 'PLAYING') {
      haptics.roundStart();
    } else if (prevStatus !== 'ENDED' && room.status === 'ENDED') {
      const playerWon =
        (room.winner === 'IMPOSTORS' && currentPlayer?.role === 'IMPOSTOR') ||
        (room.winner === 'CREW' && currentPlayer?.role !== 'IMPOSTOR');
      if (playerWon) {
        haptics.victory();
      } else {
        haptics.defeat();
      }
    }
  }, [currentPlayer?.role, room, session.mode]);

  // Rhythmic vibration, defuse feedback, and -10s warning during active sabotage
  const isSabotageActive =
    room?.status === 'PLAYING' && Boolean(room.sabotage_ends_at);
  useEffect(() => {
    if (session.mode !== 'PLAYER' || !room) {
      return;
    }

    const wasActive = prevSabotageActiveRef.current;
    prevSabotageActiveRef.current = isSabotageActive;

    if (wasActive && !isSabotageActive && room.status === 'PLAYING' && isPlayerAlive) {
      haptics.sabotageDefused();
    }
  }, [isPlayerAlive, isSabotageActive, room, session.mode]);

  useEffect(() => {
    if (
      session.mode !== 'PLAYER' ||
      !isPlayerAlive ||
      !isSabotageActive ||
      !room?.sabotage_ends_at
    ) {
      return;
    }

    haptics.sabotagePulse();
    const intervalId = window.setInterval(() => {
      haptics.sabotagePulse();
    }, 2500);

    const endsMs = Date.parse(room.sabotage_ends_at);
    const warnDelayMs = Number.isNaN(endsMs) ? -1 : endsMs - 10_000 - Date.now();
    const warnTimerId =
      warnDelayMs > 0
        ? window.setTimeout(() => {
            haptics.tenSecondsWarning();
          }, warnDelayMs)
        : null;

    return () => {
      window.clearInterval(intervalId);
      if (warnTimerId !== null) {
        window.clearTimeout(warnTimerId);
      }
    };
  }, [isPlayerAlive, isSabotageActive, room?.sabotage_ends_at, session.mode]);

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
          AmongOlo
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
        onRoomUpdated={handleRoomUpdated}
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

function isTestRoute(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    window.location.pathname === '/test' ||
    new URLSearchParams(window.location.search).has('test')
  );
}

export default function App() {
  const [testModeOpen, setTestModeOpen] = useState<boolean>(isTestRoute);
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(
    getInviteCodeFromUrl,
  );
  const [playerId, setPlayerId] = useState<string>('');
  const [nickname, setNickname] = useState<string>(
    () => getStoredSession().nickname,
  );
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isRestoring, setIsRestoring] = useState<boolean>(isSupabaseConfigured);
  const [homeNotice, setHomeNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const stored = getStoredSession();

    if (!isSupabaseConfigured || !supabase) {
      setIsRestoring(false);
      return () => {
        active = false;
      };
    }

    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) {
          return;
        }
        setPlayerId(nextSession?.user?.id ?? '');
      },
    );

    const restore = async () => {
      const inviteCode = getInviteCodeFromUrl();
      try {
        const uid = await ensureAnonymousSession();
        if (!active) {
          return;
        }
        setPlayerId(uid);

        if (inviteCode) {
          if (stored.roomCode === inviteCode && stored.mode === 'PLAYER') {
            const existingSnapshot = await fetchRoomSnapshot(inviteCode);
            if (!active) {
              return;
            }
            if (
              existingSnapshot &&
              existingSnapshot.players.some((p) => p.id === uid)
            ) {
              clearInviteCodeFromUrl();
              setInviteRoomCode(null);
              setSession({
                roomCode: existingSnapshot.room.code,
                mode: 'PLAYER',
                snapshot: existingSnapshot,
              });
              return;
            }
          }

          const savedNickname = stored.nickname.trim();
          if (savedNickname) {
            try {
              const snapshot = await joinRoomAsPlayer(
                inviteCode,
                uid,
                savedNickname,
              );
              if (!active) {
                return;
              }
              saveRoomSession({
                roomCode: snapshot.room.code,
                nickname: savedNickname,
                mode: 'PLAYER',
              });
              clearInviteCodeFromUrl();
              setInviteRoomCode(null);
              setHomeNotice(null);
              setSession({
                roomCode: snapshot.room.code,
                mode: 'PLAYER',
                snapshot,
              });
            } catch (inviteErr) {
              if (!active) {
                return;
              }
              clearInviteCodeFromUrl();
              setInviteRoomCode(inviteCode);
              setHomeNotice(
                inviteErr instanceof Error
                  ? inviteErr.message
                  : 'Impossibile entrare nella stanza',
              );
            }
            return;
          }

          // First-time user without nickname: keep URL and pre-fill code
          setInviteRoomCode(inviteCode);
          return;
        }

        if (!stored.roomCode) {
          return;
        }

        const snapshot = await fetchRoomSnapshot(stored.roomCode);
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

        const stillInRoom = snapshot.players.some((p) => p.id === uid);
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
      } catch (err) {
        if (!active) {
          return;
        }
        if (stored.roomCode) {
          clearRoomSession();
        }
        setHomeNotice(
          err instanceof Error
            ? err.message
            : 'Impossibile inizializzare la sessione',
        );
      } finally {
        if (active) {
          setIsRestoring(false);
        }
      }
    };

    void restore();

    return () => {
      active = false;
      authSubscription.subscription.unsubscribe();
    };
  }, []);

  const handleSessionReady = useCallback(
    (snapshot: RoomSnapshot, mode: SessionMode, nextNickname?: string) => {
      if (supabase) {
        void supabase.auth.getSession().then(({ data }) => {
          if (data.session?.user?.id) {
            setPlayerId(data.session.user.id);
          }
        });
      }
      saveRoomSession({
        roomCode: snapshot.room.code,
        nickname: nextNickname,
        mode,
      });
      clearInviteCodeFromUrl();
      setInviteRoomCode(null);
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

  const handleExitSession = useCallback(
    (notice?: string) => {
      if (session?.mode === 'HUB') {
        void leaveHub(session.snapshot.room.id).catch(() => {
          // Ignore network errors while exiting hub
        });
      }
      clearRoomSession();
      setSession(null);
      setHomeNotice(notice ?? null);
    },
    [session],
  );

  const handleOpenTestMode = useCallback(() => {
    setTestModeOpen(true);
    if (typeof window !== 'undefined' && window.location.pathname !== '/test') {
      window.history.replaceState(null, '', '/test');
    }
  }, []);

  const handleCloseTestMode = useCallback(() => {
    setTestModeOpen(false);
    if (typeof window !== 'undefined' && isTestRoute()) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  if (testModeOpen) {
    return <MinigameTestPage onExit={handleCloseTestMode} />;
  }

  if (isRestoring) {
    return (
      <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col items-center justify-center gap-gutter-sm text-center">
        <span className="font-display text-display-lg-mobile text-on-background">
          AmongOlo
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
      inviteRoomCode={inviteRoomCode}
      notice={homeNotice}
      onDismissNotice={() => setHomeNotice(null)}
      onSessionReady={handleSessionReady}
      onOpenTestMode={handleOpenTestMode}
    />
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useRoomRealtime } from '@/hooks/useRoomRealtime';
import { fetchRoomSnapshot, type RoomSnapshot } from '@/lib/roomService';
import {
  clearRoomSession,
  getOrCreatePlayerId,
  getStoredSession,
  saveRoomSession,
} from '@/lib/storage';
import { isSupabaseConfigured } from '@/lib/supabase';
import { HomePage } from '@/pages/HomePage';
import { HubPage } from '@/pages/HubPage';
import { LobbyPage } from '@/pages/LobbyPage';
import { RevealPlaceholderPage } from '@/pages/RevealPlaceholderPage';
import type { SessionMode } from '@/types';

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

  const { room, players, isRefreshing, syncError, setRoom, setPlayers } =
    useRoomRealtime({
      roomCode: session.roomCode,
      playerId,
      mode: session.mode,
      initialRoom: session.snapshot.room,
      initialPlayers: session.snapshot.players,
      onRoomClosed: handleRoomClosed,
      onKicked: handleKicked,
    });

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
        isRefreshing={isRefreshing}
        syncError={syncError}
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
        onRoomChange={(next) => setRoom(next)}
        onPlayersChange={(next) => setPlayers(next)}
        onLeftRoom={() => onExit()}
      />
    );
  }

  return (
    <RevealPlaceholderPage
      room={room}
      players={players}
      playerId={playerId}
      onRoomChange={(next) => setRoom(next)}
      onLeftRoom={() => onExit()}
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

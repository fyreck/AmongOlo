import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2 } from 'lucide-react';
import { HostResetButton } from '@/components/game/HostResetButton';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import {
  castVote,
  resolveMeetingVotes,
  type RoomSnapshot,
} from '@/lib/roomService';
import type { Player, Room, Vote } from '@/types';

interface MeetingPageProps {
  room: Room;
  players: Player[];
  votes: Vote[];
  playerId: string;
  onRoomUpdated: (room: Room) => void;
  onVoteCast: (vote: Vote) => void;
  onResetToLobby: (snapshot: RoomSnapshot) => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function MeetingPage({
  room,
  players,
  votes,
  playerId,
  onRoomUpdated,
  onVoteCast,
  onResetToLobby,
}: MeetingPageProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tallyMeetingRef = useRef<number | null>(null);
  const warnedMeetingRef = useRef<number | null>(null);
  const prevRemainingRef = useRef<number | null>(null);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const isAlive = currentPlayer?.status === 'ALIVE';

  const meetingVotes = votes.filter((v) => v.meeting_count === room.meeting_count);
  const voterIds = new Set(meetingVotes.map((v) => v.voter_id));
  const hasVoted = voterIds.has(playerId);

  const alivePlayers = players.filter((p) => p.status === 'ALIVE');
  const votedAliveCount = alivePlayers.filter((p) => voterIds.has(p.id)).length;

  const endsMs = room.meeting_ends_at ? Date.parse(room.meeting_ends_at) : Number.NaN;
  const remainingSec = Number.isNaN(endsMs)
    ? room.settings.meetingTime
    : Math.max(0, Math.ceil((endsMs - nowMs) / 1000));

  useEffect(() => {
    setSelectedTargetId(null);
    tallyMeetingRef.current = null;
    warnedMeetingRef.current = null;
    prevRemainingRef.current = null;
  }, [room.meeting_count]);

  useEffect(() => {
    if (
      prevRemainingRef.current !== null &&
      prevRemainingRef.current > 10 &&
      remainingSec <= 10 &&
      remainingSec > 0 &&
      warnedMeetingRef.current !== room.meeting_count
    ) {
      warnedMeetingRef.current = room.meeting_count;
      haptics.tenSecondsWarning();
    }
    prevRemainingRef.current = remainingSec;
  }, [remainingSec, room.meeting_count]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!isHost || room.status !== 'MEETING') {
      return;
    }

    const allVoted =
      alivePlayers.length > 0 && votedAliveCount >= alivePlayers.length;
    const timedOut = !Number.isNaN(endsMs) && nowMs >= endsMs;

    if ((allVoted || timedOut) && tallyMeetingRef.current !== room.meeting_count) {
      tallyMeetingRef.current = room.meeting_count;
      void resolveMeetingVotes(room.id, room.meeting_count)
        .then((updated) => {
          if (updated) {
            onRoomUpdated(updated);
          }
        })
        .catch((err) => {
          tallyMeetingRef.current = null;
          setError(
            err instanceof Error ? err.message : 'Errore conteggio voti',
          );
        });
    }
  }, [
    alivePlayers.length,
    endsMs,
    isHost,
    nowMs,
    onRoomUpdated,
    room.id,
    room.meeting_count,
    room.status,
    votedAliveCount,
  ]);

  const submitVote = async (targetId: string | null) => {
    if (!isAlive || hasVoted || isVoting) {
      return;
    }

    setError(null);
    setIsVoting(true);
    try {
      const vote = await castVote(
        room.id,
        room.meeting_count,
        playerId,
        targetId,
      );
      onVoteCast(vote);
      setSelectedTargetId(null);
      haptics.voteCast();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore invio voto');
    } finally {
      setIsVoting(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-md mx-auto flex flex-col">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex flex-col gap-gutter-sm">
        <div className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <h1 className="font-headline text-headline-md text-on-background">
              RIUNIONE D&apos;EMERGENZA
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              {room.meeting_reason ?? 'Discussione e voto segreto'}
            </p>
          </div>
          <span className="font-display text-display-lg-mobile text-primary tabular-nums shrink-0">
            {formatTimer(remainingSec)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
            VOTI: {votedAliveCount} / {alivePlayers.length}
          </span>
          {isHost && (
            <HostResetButton
              roomId={room.id}
              onResetComplete={onResetToLobby}
              onError={setError}
            />
          )}
        </div>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-gutter-xl flex flex-col gap-gutter-md">
        {error && (
          <div
            role="alert"
            className="bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="font-body text-body-md text-on-surface">
              {error}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-gutter-sm items-stretch">
          {players.map((player) => {
            const isEliminated = player.status !== 'ALIVE';
            const playerVoted = voterIds.has(player.id);
            const isSelected = selectedTargetId === player.id;
            const canSelect = isAlive && !hasVoted && !isEliminated && !isVoting;

            if (isEliminated) {
              return (
                <div
                  key={player.id}
                  aria-disabled="true"
                  className="bg-background border border-outline rounded-md p-gutter-md flex flex-col justify-between gap-gutter-sm"
                >
                  <span className="font-body text-body-md text-on-surface-variant line-through truncate">
                    {player.name}
                  </span>
                  <span className="font-code text-label-sm uppercase text-on-surface-variant">
                    ELIMINATO
                  </span>
                </div>
              );
            }

            return (
              <div
                key={player.id}
                role={canSelect ? 'button' : undefined}
                tabIndex={canSelect ? 0 : undefined}
                onClick={() => {
                  if (canSelect) {
                    setSelectedTargetId((prev) =>
                      prev === player.id ? null : player.id,
                    );
                  }
                }}
                onKeyDown={(event) => {
                  if (canSelect && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    setSelectedTargetId((prev) =>
                      prev === player.id ? null : player.id,
                    );
                  }
                }}
                className={`border rounded-md p-gutter-md flex flex-col justify-between gap-gutter-sm transition-colors duration-state-change ease-state-change ${
                  isSelected
                    ? 'bg-surface-container border-primary'
                    : canSelect
                      ? 'bg-surface hover:bg-surface-container border-outline cursor-pointer'
                      : 'bg-surface border-outline'
                }`}
              >
                <div className="flex items-center justify-between gap-gutter-xs">
                  <span className="font-body text-body-md text-on-surface truncate">
                    {player.name}
                  </span>
                  {isSelected ? (
                    <CheckCircle2
                      className="w-5 h-5 text-primary shrink-0"
                      aria-hidden="true"
                    />
                  ) : playerVoted ? (
                    <Check
                      className="w-5 h-5 text-success shrink-0"
                      aria-label="Ha votato"
                    />
                  ) : null}
                </div>

                {isSelected && canSelect ? (
                  <button
                    type="button"
                    disabled={isVoting}
                    onClick={(event) => {
                      event.stopPropagation();
                      void submitVote(player.id);
                    }}
                    className="min-h-[44px] w-full bg-primary hover:bg-primary-hover text-on-primary rounded border border-primary px-gutter-sm py-gutter-xs font-label text-label-sm uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
                  >
                    {isVoting ? 'INVIO' : 'CONFERMA VOTO'}
                  </button>
                ) : (
                  <span
                    className={`font-code text-label-sm uppercase ${
                      playerVoted ? 'text-success' : 'text-on-surface-variant'
                    }`}
                  >
                    {playerVoted ? 'VOTATO' : 'IN ATTESA'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </main>

      <footer className="sticky bottom-0 z-20 w-full bg-background border-t border-outline">
        <div className="max-w-md mx-auto px-page-margin py-gutter-md">
          {!isAlive ? (
            <div className="min-h-[56px] w-full bg-surface border border-outline rounded flex items-center justify-center px-gutter-md">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                SEI ELIMINATO • SOLO SPETTATORE
              </span>
            </div>
          ) : hasVoted ? (
            <div className="min-h-[56px] w-full bg-surface border border-outline rounded flex items-center justify-center px-gutter-md">
              <span className="font-code text-label-sm uppercase text-success tabular-nums">
                VOTO REGISTRATO • VOTI {votedAliveCount}/{alivePlayers.length}
              </span>
            </div>
          ) : (
            <Button
              variant="secondary"
              disabled={isVoting}
              onClick={() => void submitVote(null)}
            >
              {isVoting ? 'INVIO VOTO' : 'SALTA VOTO (SKIP)'}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}

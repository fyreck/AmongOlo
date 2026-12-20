import { useEffect, useRef, useState } from 'react';
import { HostResetButton } from '@/components/game/HostResetButton';
import { tallyMeetingVotes } from '@/lib/gameRules';
import { finishMeetingResult, type RoomSnapshot } from '@/lib/roomService';
import {
  MEETING_RESULT_DURATION_SECONDS,
  type Player,
  type Room,
  type Vote,
} from '@/types';

interface MeetingResultPageProps {
  room: Room;
  players: Player[];
  votes: Vote[];
  playerId: string;
  onRoomUpdated: (room: Room) => void;
  onResetToLobby: (snapshot: RoomSnapshot) => void;
}

export function MeetingResultPage({
  room,
  players,
  votes,
  playerId,
  onRoomUpdated,
  onResetToLobby,
}: MeetingResultPageProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const finishTriggeredRef = useRef<number | null>(null);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);

  const endsMs = room.meeting_ends_at ? Date.parse(room.meeting_ends_at) : Number.NaN;
  const remainingSec = Number.isNaN(endsMs)
    ? MEETING_RESULT_DURATION_SECONDS
    : Math.max(
        0,
        Math.min(
          MEETING_RESULT_DURATION_SECONDS,
          Math.ceil((endsMs - nowMs) / 1000),
        ),
      );

  const meetingVotes = votes.filter((v) => v.meeting_count === room.meeting_count);
  const tally = tallyMeetingVotes(
    meetingVotes,
    // Count all votes recorded in this meeting regardless of post-eject GHOST update
    players.map((p) => ({ ...p, status: 'ALIVE' as const })),
    room.meeting_count,
  );

  useEffect(() => {
    finishTriggeredRef.current = null;
  }, [room.meeting_count]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!isHost || room.status !== 'VOTING') {
      return;
    }

    const expired = !Number.isNaN(endsMs) && nowMs >= endsMs;
    if (expired && finishTriggeredRef.current !== room.meeting_count) {
      finishTriggeredRef.current = room.meeting_count;
      void finishMeetingResult(room.id)
        .then((updated) => {
          if (updated) {
            onRoomUpdated(updated);
          }
        })
        .catch(() => {
          finishTriggeredRef.current = null;
        });
    }
  }, [endsMs, isHost, nowMs, onRoomUpdated, room.id, room.meeting_count, room.status]);

  const votedEntries = Object.entries(tally.countsByTarget)
    .sort((a, b) => b[1] - a[1])
    .map(([targetId, count]) => ({
      id: targetId,
      name: players.find((p) => p.id === targetId)?.name ?? 'Giocatore',
      count,
    }));

  return (
    <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col justify-between gap-section">
      <header className="pt-gutter-md flex flex-col items-center text-center gap-gutter-xs">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          ESITO VOTAZIONE
        </span>
        <span className="font-display text-display-lg-mobile text-on-background tabular-nums">
          00:{String(remainingSec).padStart(2, '0')}
        </span>
      </header>

      <main className="flex flex-col gap-gutter-lg w-full">
        <article className="bg-surface border border-primary rounded-md p-gutter-xl text-center flex flex-col gap-gutter-md">
          <h1 className="font-headline text-headline-md text-on-background">
            {room.meeting_reason ?? tally.outcomeText}
          </h1>
          <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
            VOTI TOTALI: {tally.totalVotes}
          </span>
        </article>

        <section className="bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
            CONTEGGIO VOTI
          </h2>
          {votedEntries.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-gutter-sm border-t border-outline pt-gutter-sm"
            >
              <span className="font-body text-body-md text-on-surface truncate">
                {entry.name}
              </span>
              <span className="font-code text-headline-md text-on-surface tabular-nums">
                {entry.count}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between gap-gutter-sm border-t border-outline pt-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              SKIP
            </span>
            <span className="font-code text-headline-md text-on-surface-variant tabular-nums">
              {tally.skipCount}
            </span>
          </div>
        </section>
      </main>

      <footer className="flex justify-center">
        {isHost && (
          <HostResetButton
            roomId={room.id}
            onResetComplete={onResetToLobby}
          />
        )}
      </footer>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  LogOut,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TaskProgressBar } from '@/components/game/TaskProgressBar';
import { Button } from '@/components/ui/Button';
import { tallyMeetingVotes } from '@/lib/gameRules';
import {
  callMeeting,
  confirmHubSabotageDefuse,
  type RoomSnapshot,
} from '@/lib/roomService';
import {
  playMeetingAlarm,
  playSynthesizedSiren,
  startSirenLoop,
  stopSirenLoop,
  unlockSirenAudio,
} from '@/lib/sirenAudio';
import { MINIGAMES, isMinigameEnabled } from '@/minigames/registry';
import { EndedPage } from '@/pages/EndedPage';
import {
  MEETING_RESULT_DURATION_SECONDS,
  MIN_PLAYERS_TO_START,
  SABOTAGE_REQUIRED_PHONE_DEFUSERS,
  getMaxImpostorsForPlayers,
  type Player,
  type Room,
  type Task,
  type Vote,
} from '@/types';

interface HubPageProps {
  room: Room;
  players: Player[];
  tasks: Task[];
  votes: Vote[];
  isRefreshing: boolean;
  syncError: string | null;
  onRoomUpdated: (room: Room) => void;
  onSnapshotChange: (snapshot: RoomSnapshot) => void;
  onExit: () => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function HubPage({
  room,
  players,
  tasks,
  votes,
  isRefreshing,
  syncError,
  onRoomUpdated,
  onSnapshotChange,
  onExit,
}: HubPageProps) {
  const [sirenEnabled, setSirenEnabled] = useState(false);
  const [isTestingAudio, setIsTestingAudio] = useState(false);
  const [isCallingEmergency, setIsCallingEmergency] = useState(false);
  const [isDefusingHub, setIsDefusingHub] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [blinkAlt, setBlinkAlt] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const lastAlarmMeetingRef = useRef<number>(0);

  const alivePlayers = players.filter((p) => p.status === 'ALIVE');
  const aliveCount = alivePlayers.length;
  const activeMinigameCount = MINIGAMES.filter((m) =>
    isMinigameEnabled(m, room.settings),
  ).length;

  const sabotageEndsMs = room.sabotage_ends_at
    ? Date.parse(room.sabotage_ends_at)
    : Number.NaN;
  const isSabotageActive =
    room.status === 'PLAYING' &&
    !Number.isNaN(sabotageEndsMs) &&
    room.sabotage_ends_at !== null;
  const sabotageRemainingSec = isSabotageActive
    ? Math.max(0, Math.ceil((sabotageEndsMs - nowMs) / 1000))
    : 0;

  const aliveCrewIds = new Set(
    players
      .filter((p) => p.role === 'CREW' && p.status === 'ALIVE')
      .map((p) => p.id),
  );
  const defuserCount = room.sabotage_defusers.filter((id) =>
    aliveCrewIds.has(id),
  ).length;
  const displayedPhoneCount = Math.min(
    defuserCount,
    SABOTAGE_REQUIRED_PHONE_DEFUSERS,
  );
  const phonesReady = defuserCount >= SABOTAGE_REQUIRED_PHONE_DEFUSERS;
  const hubDefused = room.sabotage_hub_defused;

  const emergencyCooldownSec = room.settings.emergencyCooldown;
  const roundStartMs = room.round_started_at
    ? Date.parse(room.round_started_at)
    : Number.NaN;
  const roundElapsedSec = Number.isNaN(roundStartMs)
    ? emergencyCooldownSec
    : Math.max(0, (nowMs - roundStartMs) / 1000);
  const graceWaitSec = Math.max(
    0,
    Math.ceil(emergencyCooldownSec - roundElapsedSec),
  );
  const canCallEmergency =
    room.status === 'PLAYING' &&
    !isSabotageActive &&
    graceWaitSec === 0 &&
    !isCallingEmergency;

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(intervalId);
  }, []);

  // Discrete non-CSS-animated red flash for active sabotage banner
  useEffect(() => {
    if (!isSabotageActive) {
      setBlinkAlt(false);
      return;
    }
    const intervalId = window.setInterval(() => {
      setBlinkAlt((prev) => !prev);
    }, 500);
    return () => window.clearInterval(intervalId);
  }, [isSabotageActive]);

  // Siren loop during active sabotage
  useEffect(() => {
    if (sirenEnabled && isSabotageActive) {
      void startSirenLoop();
    } else {
      stopSirenLoop();
    }
    return () => {
      stopSirenLoop();
    };
  }, [isSabotageActive, sirenEnabled]);

  // Short alarm sound when entering a meeting
  useEffect(() => {
    if (
      sirenEnabled &&
      room.status === 'MEETING' &&
      room.meeting_count > lastAlarmMeetingRef.current
    ) {
      lastAlarmMeetingRef.current = room.meeting_count;
      stopSirenLoop();
      void playMeetingAlarm();
    }
  }, [room.meeting_count, room.status, sirenEnabled]);

  useEffect(() => {
    return () => {
      stopSirenLoop();
    };
  }, []);

  // Clear stale notices (e.g. a failed emergency call) whenever the phase or sabotage changes
  useEffect(() => {
    setNotice(null);
  }, [isSabotageActive, room.status]);

  if (room.status === 'ENDED') {
    return (
      <EndedPage
        room={room}
        players={players}
        tasks={tasks}
        playerId=""
        mode="HUB"
        onExit={onExit}
      />
    );
  }

  const handleToggleSiren = async () => {
    setNotice(null);
    if (!sirenEnabled) {
      const unlocked = await unlockSirenAudio();
      if (unlocked) {
        setSirenEnabled(true);
      } else {
        setNotice('Impossibile attivare la Web Audio API su questo dispositivo');
      }
      return;
    }
    stopSirenLoop();
    setSirenEnabled(false);
  };

  const handleTestAudio = async () => {
    if (isTestingAudio) {
      return;
    }
    setNotice(null);
    setIsTestingAudio(true);
    try {
      const unlocked = await unlockSirenAudio();
      if (unlocked) {
        setSirenEnabled(true);
        await playSynthesizedSiren(1600);
      } else {
        setNotice('Impossibile riprodurre il test audio');
      }
    } finally {
      window.setTimeout(() => {
        setIsTestingAudio(false);
      }, 1600);
    }
  };

  const handleHubDefuse = async () => {
    if (!isSabotageActive || hubDefused || isDefusingHub) {
      return;
    }

    setNotice(null);
    setIsDefusingHub(true);
    try {
      const updated = await confirmHubSabotageDefuse(room.id);
      onRoomUpdated(updated);
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : 'Errore disinnesco sabotaggio da Hub',
      );
    } finally {
      setIsDefusingHub(false);
    }
  };

  const handleEmergencyClick = async () => {
    if (!canCallEmergency) {
      if (room.status !== 'PLAYING') {
        setNotice('Disponibile durante il round di gioco');
      } else if (isSabotageActive) {
        setNotice('Impossibile chiamare emergenza durante un sabotaggio');
      } else if (graceWaitSec > 0) {
        setNotice(`Emergenza disponibile tra ${graceWaitSec}s`);
      }
      return;
    }

    setNotice(null);
    setIsCallingEmergency(true);
    try {
      const snapshot = await callMeeting({
        roomId: room.id,
        reason: "Riunione d'emergenza",
        isEmergency: true,
      });
      if (snapshot) {
        onSnapshotChange(snapshot);
      }
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Errore avvio emergenza',
      );
    } finally {
      setIsCallingEmergency(false);
    }
  };

  const statusLabel =
    room.status === 'LOBBY'
      ? `IN ATTESA IN LOBBY • ${players.length} GIOCATORI`
      : room.status === 'REVEAL'
        ? `ASSEGNAZIONE RUOLI • ${aliveCount} VIVI`
        : room.status === 'PLAYING'
          ? `PARTITA IN CORSO • ${aliveCount} VIVI`
          : room.status === 'MEETING'
            ? `RIUNIONE IN CORSO • ${aliveCount} VIVI`
            : `ESITO VOTAZIONE • ${aliveCount} VIVI`;

  const meetingVotes = votes.filter((v) => v.meeting_count === room.meeting_count);
  const voterIds = new Set(meetingVotes.map((v) => v.voter_id));
  const votedAliveCount = alivePlayers.filter((p) => voterIds.has(p.id)).length;
  const meetingEndsMs = room.meeting_ends_at
    ? Date.parse(room.meeting_ends_at)
    : Number.NaN;
  const meetingRemainingSec = Number.isNaN(meetingEndsMs)
    ? 0
    : Math.max(0, Math.ceil((meetingEndsMs - nowMs) / 1000));

  const votingTally = tallyMeetingVotes(
    meetingVotes,
    players.map((p) => ({ ...p, status: 'ALIVE' as const })),
    room.meeting_count,
  );
  const votingResultEntries = Object.entries(votingTally.countsByTarget)
    .sort((a, b) => b[1] - a[1])
    .map(([targetId, count]) => ({
      id: targetId,
      name: players.find((p) => p.id === targetId)?.name ?? 'Giocatore',
      count,
    }));

  return (
    <div className="min-h-screen w-full max-w-7xl mx-auto px-gutter-lg md:px-gutter-xl py-gutter-md flex flex-col justify-between gap-gutter-md">
      <header className="w-full flex flex-wrap items-center justify-between gap-gutter-lg">
        <TaskProgressBar
          tasks={room.status === 'LOBBY' ? [] : tasks}
          variant="hub"
        />

        <div className="flex items-center gap-gutter-md shrink-0">
          <div className="bg-surface border border-outline rounded-md px-gutter-lg py-gutter-md flex flex-col items-end gap-gutter-xs">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              STANZA
            </span>
            <span className="font-code text-code-otp text-on-background tabular-nums">
              {room.code}
            </span>
          </div>

          <Button variant="secondary" onClick={onExit} className="w-auto">
            <LogOut
              className="w-5 h-5 text-on-surface-variant shrink-0"
              aria-hidden="true"
            />
            <span>ESCI</span>
          </Button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center gap-gutter-lg w-full">
        {isSabotageActive && (
          <div
            role="alert"
            className={`w-full max-w-3xl border-2 border-primary rounded-md px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg ${
              blinkAlt ? 'bg-primary/25' : 'bg-surface'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <ShieldAlert
                  className="w-8 h-8 text-primary shrink-0"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-display text-display-lg-mobile uppercase text-primary">
                    SABOTAGGIO ATTIVO
                  </span>
                  <span className="font-code text-label-sm uppercase text-on-surface-variant">
                    SERVONO 2 TELEFONI + 1 HUB
                  </span>
                </div>
              </div>
              <span className="font-display text-display-lg text-primary tabular-nums">
                {formatTimer(sabotageRemainingSec)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-gutter-md">
              <div
                className={`bg-background border rounded-md px-gutter-lg py-gutter-md flex flex-col gap-gutter-xs ${
                  phonesReady ? 'border-success' : 'border-outline'
                }`}
              >
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  TELEFONI CIVILI
                </span>
                <span
                  className={`font-display text-display-lg-mobile tabular-nums ${
                    phonesReady ? 'text-success' : 'text-on-surface'
                  }`}
                >
                  {displayedPhoneCount} / {SABOTAGE_REQUIRED_PHONE_DEFUSERS}
                </span>
              </div>

              <div
                className={`bg-background border rounded-md px-gutter-lg py-gutter-md flex flex-col gap-gutter-xs ${
                  hubDefused ? 'border-success' : 'border-outline'
                }`}
              >
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  HUB TAVOLO
                </span>
                <span
                  className={`font-display text-display-lg-mobile tabular-nums ${
                    hubDefused ? 'text-success' : 'text-on-surface'
                  }`}
                >
                  {hubDefused ? '1 / 1' : '0 / 1'}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={hubDefused || isDefusingHub}
              aria-pressed={hubDefused}
              onClick={() => void handleHubDefuse()}
              className={`min-h-[72px] w-full rounded border-2 px-gutter-lg py-gutter-md flex items-center justify-center gap-gutter-sm font-label text-label-lg uppercase transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:cursor-not-allowed ${
                hubDefused
                  ? 'bg-success border-success text-on-success'
                  : 'bg-primary hover:bg-primary-hover active:bg-primary-hover border-primary text-on-primary disabled:opacity-60'
              }`}
            >
              {hubDefused ? (
                <>
                  <Check className="w-6 h-6 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    HUB CONFERMATO (1/1) • TELEFONI {displayedPhoneCount}/
                    {SABOTAGE_REQUIRED_PHONE_DEFUSERS}
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-6 h-6 shrink-0" aria-hidden="true" />
                  <span>
                    {isDefusingHub
                      ? 'CONFERMA IN CORSO'
                      : phonesReady
                        ? 'DISINNESCA SABOTAGGIO'
                        : 'CONFERMA DISINNESCO HUB'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {syncError && (
          <div
            role="alert"
            className="w-full max-w-xl bg-surface border border-primary rounded p-gutter-md flex items-center gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0"
              aria-hidden="true"
            />
            <span className="font-body text-body-md text-on-surface">
              {syncError}
            </span>
          </div>
        )}

        {room.status === 'MEETING' ? (
          <div className="w-full max-w-4xl flex flex-col gap-gutter-lg">
            <section className="bg-surface border border-primary rounded-md p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-lg">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  RIUNIONE D&apos;EMERGENZA
                </span>
                <h2 className="font-headline text-headline-md text-on-background">
                  {room.meeting_reason ?? 'Discussione e voto segreto'}
                </h2>
                <span className="font-display text-display-lg-mobile text-on-surface tabular-nums">
                  VOTI: {votedAliveCount} / {aliveCount}
                </span>
              </div>
              <span className="font-display text-display-lg text-primary tabular-nums">
                {formatTimer(meetingRemainingSec)}
              </span>
            </section>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-gutter-sm">
              {players.map((player) => {
                const isEliminated = player.status !== 'ALIVE';
                const hasVoted = voterIds.has(player.id);
                return (
                  <div
                    key={player.id}
                    className={`border rounded-md p-gutter-md flex flex-col gap-gutter-xs ${
                      isEliminated
                        ? 'bg-background border-outline'
                        : 'bg-surface border-outline'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span
                        className={`font-body text-body-md truncate ${
                          isEliminated
                            ? 'text-on-surface-variant line-through'
                            : 'text-on-surface'
                        }`}
                      >
                        {player.name}
                      </span>
                      {!isEliminated && hasVoted && (
                        <Check
                          className="w-4 h-4 text-success shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <span
                      className={`font-code text-label-sm uppercase ${
                        isEliminated
                          ? 'text-on-surface-variant'
                          : hasVoted
                            ? 'text-success'
                            : 'text-on-surface-variant'
                      }`}
                    >
                      {isEliminated
                        ? 'ELIMINATO'
                        : hasVoted
                          ? 'VOTATO'
                          : 'IN ATTESA'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : room.status === 'VOTING' ? (
          <div className="w-full max-w-2xl flex flex-col gap-gutter-lg">
            <section className="bg-surface border border-primary rounded-md p-gutter-xl text-center flex flex-col gap-gutter-md">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                ESITO VOTAZIONE • 00:
                {String(
                  Math.min(MEETING_RESULT_DURATION_SECONDS, meetingRemainingSec),
                ).padStart(2, '0')}
              </span>
              <h2 className="font-display text-display-lg-mobile text-on-background">
                {room.meeting_reason ?? votingTally.outcomeText}
              </h2>
            </section>

            <section className="bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
              {votingResultEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between border-t border-outline pt-gutter-sm first:border-t-0 first:pt-0"
                >
                  <span className="font-body text-body-md text-on-surface">
                    {entry.name}
                  </span>
                  <span className="font-code text-headline-md text-on-surface tabular-nums">
                    {entry.count}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-outline pt-gutter-sm">
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  SKIP
                </span>
                <span className="font-code text-headline-md text-on-surface-variant tabular-nums">
                  {votingTally.skipCount}
                </span>
              </div>
            </section>
          </div>
        ) : (
          <>
            {room.status !== 'LOBBY' && !isSabotageActive && (
            <div className="w-60 h-60 md:w-64 md:h-64 rounded-full bg-surface border-4 border-primary p-gutter-md flex items-center justify-center">
              <button
                type="button"
                disabled={isCallingEmergency || room.status !== 'PLAYING'}
                onClick={() => void handleEmergencyClick()}
                className={`w-full h-full rounded-full border-2 border-outline flex flex-col items-center justify-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-outline-focus ${
                  canCallEmergency
                    ? 'bg-primary hover:bg-primary-hover active:bg-primary-hover text-on-primary'
                    : 'bg-surface-container text-on-surface-variant opacity-70'
                }`}
              >
                <Megaphone className="w-10 h-10 shrink-0" aria-hidden="true" />
                <span className="font-display text-display-lg-mobile md:text-display-lg uppercase">
                  EMERGENZA
                </span>
                {room.status === 'PLAYING' && graceWaitSec > 0 && (
                  <span className="font-code text-label-sm uppercase tabular-nums">
                    TRA {graceWaitSec}s
                  </span>
                )}
              </button>
            </div>
            )}

            {notice && (
              <div
                role="status"
                className="bg-surface border border-outline rounded px-gutter-lg py-gutter-sm"
              >
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  {notice}
                </span>
              </div>
            )}

            {room.status === 'LOBBY' && (
              <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-3 gap-gutter-md">
                <section
                  className="lg:col-span-2 bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm"
                  aria-label="Giocatori in lobby"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
                      GIOCATORI CONNESSI ({players.length})
                    </span>
                    {isRefreshing && (
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        SINCRONIZZAZIONE
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-gutter-sm">
                    {players.map((player) => (
                      <span
                        key={player.id}
                        className="min-h-[44px] px-gutter-md rounded border border-outline bg-background text-on-surface font-body text-body-md inline-flex items-center gap-gutter-sm"
                      >
                        <span
                          className="w-2 h-2 rounded-full bg-success shrink-0"
                          aria-hidden="true"
                        />
                        <span>{player.name}</span>
                        {player.is_host && (
                          <span className="font-code text-label-sm uppercase text-on-surface-variant">
                            HOST
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </section>

                <section
                  className="bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm"
                  aria-label="Configurazione stanza"
                >
                  <span className="font-code text-label-sm uppercase text-on-surface-variant">
                    CONFIGURAZIONE STANZA
                  </span>

                  <div className="grid grid-cols-2 gap-gutter-sm">
                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        IMPOSTORI
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {players.length >= MIN_PLAYERS_TO_START
                          ? Math.min(
                              room.settings.impostors,
                              getMaxImpostorsForPlayers(players.length),
                            )
                          : room.settings.impostors}
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        TASK
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {room.settings.tasksPerPlayer}
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        COOLDOWN KILL
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {room.settings.cooldown}s
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        CD SABOTAGGIO
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {room.settings.sabotageCooldown}s
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        DURATA SABOTAGGIO
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {room.settings.sabotageDuration}s
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        CD EMERGENZA
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {room.settings.emergencyCooldown}s
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        RIUNIONE
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {room.settings.meetingTime}s
                      </span>
                    </div>

                    <div className="bg-background border border-outline rounded p-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-code text-label-sm uppercase text-on-surface-variant">
                        TASK ATTIVE
                      </span>
                      <span className="font-code text-headline-md text-on-surface tabular-nums">
                        {activeMinigameCount}/{MINIGAMES.length}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-code text-label-sm uppercase text-on-surface-variant">
                      STANZE DELLA CASA
                    </span>
                    <div className="flex flex-wrap gap-gutter-xs">
                      {room.settings.rooms.map((roomName) => (
                        <span
                          key={roomName}
                          className="px-gutter-sm py-1 rounded border border-outline bg-background text-on-surface font-body text-body-md"
                        >
                          {roomName}
                        </span>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="w-full pt-gutter-md border-t border-outline flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex items-center gap-gutter-md">
          <span
            className={`w-3 h-3 rounded-full shrink-0 ${
              isSabotageActive ? 'bg-primary' : 'bg-success'
            }`}
            aria-hidden="true"
          />
          <span className="font-display text-display-lg-mobile uppercase text-on-background tabular-nums">
            {statusLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            aria-pressed={sirenEnabled}
            onClick={() => void handleToggleSiren()}
            className={`min-h-[56px] bg-surface hover:bg-surface-container border rounded px-gutter-lg py-gutter-sm flex items-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
              sirenEnabled ? 'border-outline' : 'border-primary'
            }`}
          >
            {sirenEnabled ? (
              <Volume2
                className="w-5 h-5 text-success shrink-0"
                aria-hidden="true"
              />
            ) : (
              <VolumeX
                className="w-5 h-5 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="font-code text-label-lg uppercase text-on-surface">
              {sirenEnabled ? 'AUDIO SIRENA: ATTIVO' : 'ATTIVA AUDIO SIRENA'}
            </span>
          </button>

          <button
            type="button"
            disabled={isTestingAudio}
            onClick={() => void handleTestAudio()}
            className="min-h-[56px] bg-surface hover:bg-surface-container border border-outline rounded px-gutter-md py-gutter-sm font-code text-label-sm uppercase text-on-surface-variant hover:text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
          >
            {isTestingAudio ? 'IN RIPRODUZIONE' : 'Test Audio'}
          </button>

          <div
            className={`min-h-[56px] bg-surface border rounded px-gutter-lg py-gutter-sm flex items-center gap-gutter-sm ${
              isSabotageActive ? 'border-primary' : 'border-outline'
            }`}
          >
            {isSabotageActive ? (
              <ShieldAlert
                className="w-5 h-5 text-primary shrink-0"
                aria-hidden="true"
              />
            ) : (
              <ShieldCheck
                className="w-5 h-5 text-success shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="font-code text-label-lg uppercase text-on-surface tabular-nums">
              {isSabotageActive
                ? `SABOTAGGIO: ${formatTimer(sabotageRemainingSec)}`
                : 'NESSUN SABOTAGGIO'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

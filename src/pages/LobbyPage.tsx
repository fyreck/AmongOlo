import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import {
  kickPlayer,
  leaveRoom,
  startMatch,
  updateRoomSettings,
  type RoomSnapshot,
} from '@/lib/roomService';
import {
  COOLDOWN_STEP,
  MAX_COOLDOWN,
  MAX_TASKS_PER_PLAYER,
  MIN_COOLDOWN,
  MIN_IMPOSTORS,
  MIN_PLAYERS_TO_START,
  MIN_TASKS_PER_PLAYER,
  ensureRoomCodes,
  getMaxImpostorsForPlayers,
  type Player,
  type Room,
  type RoomSettings,
} from '@/types';

interface LobbyPageProps {
  room: Room;
  players: Player[];
  playerId: string;
  isRefreshing: boolean;
  syncError: string | null;
  onRoomChange: (next: Room) => void;
  onPlayersChange: (next: Player[]) => void;
  onSnapshotChange: (snapshot: RoomSnapshot) => void;
  onLeftRoom: () => void;
}

export function LobbyPage({
  room,
  players,
  playerId,
  isRefreshing,
  syncError,
  onRoomChange,
  onPlayersChange,
  onSnapshotChange,
  onLeftRoom,
}: LobbyPageProps) {
  const [copied, setCopied] = useState(false);
  const [addingRoom, setAddingRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [showPostItCodes, setShowPostItCodes] = useState(false);
  const [codeDrafts, setCodeDrafts] = useState<Record<string, string>>({});

  const copyTimerRef = useRef<number | null>(null);
  const addRoomInputRef = useRef<HTMLInputElement | null>(null);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const canStart = players.length >= MIN_PLAYERS_TO_START;
  const maxAllowedImpostors = getMaxImpostorsForPlayers(players.length);
  const settings = room.settings;
  const displayedError = actionError ?? syncError;

  useEffect(() => {
    if (addingRoom) {
      addRoomInputRef.current?.focus();
    }
  }, [addingRoom]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyCode = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(room.code);
      }
      setCopied(true);
      haptics.tap();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1500);
    } catch {
      setActionError('Impossibile copiare il codice stanza');
    }
  };

  const applySettingsUpdate = async (nextSettings: RoomSettings) => {
    if (!isHost || isUpdatingSettings) {
      return;
    }

    const previousRoom = room;
    setActionError(null);
    setIsUpdatingSettings(true);
    onRoomChange({ ...room, settings: nextSettings });

    try {
      const updated = await updateRoomSettings(room.id, nextSettings);
      onRoomChange(updated);
    } catch (err) {
      onRoomChange(previousRoom);
      setActionError(
        err instanceof Error ? err.message : 'Errore salvataggio impostazioni',
      );
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleAddRoomSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newRoomName.trim();
    if (!trimmed) {
      setActionError('Inserisci il nome della stanza');
      return;
    }

    const duplicate = settings.rooms.some(
      (name) => name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setActionError('Stanza già presente in elenco');
      return;
    }

    setNewRoomName('');
    setAddingRoom(false);
    const nextRooms = [...settings.rooms, trimmed];
    const nextCodes = settings.postItEnabled
      ? ensureRoomCodes(nextRooms, settings.roomCodes)
      : settings.roomCodes;
    await applySettingsUpdate({
      ...settings,
      rooms: nextRooms,
      roomCodes: nextCodes,
    });
  };

  const handleRemoveRoom = async (roomName: string) => {
    if (settings.rooms.length <= 1) {
      setActionError('Serve almeno una stanza attiva');
      return;
    }

    const nextRooms = settings.rooms.filter((item) => item !== roomName);
    const nextCodes = settings.postItEnabled
      ? ensureRoomCodes(nextRooms, settings.roomCodes)
      : settings.roomCodes;
    await applySettingsUpdate({
      ...settings,
      rooms: nextRooms,
      roomCodes: nextCodes,
    });
  };

  const handleChangeImpostors = async (delta: number) => {
    const nextValue = Math.min(
      maxAllowedImpostors,
      Math.max(MIN_IMPOSTORS, settings.impostors + delta),
    );
    if (nextValue === settings.impostors) {
      return;
    }
    await applySettingsUpdate({
      ...settings,
      impostors: nextValue,
    });
  };

  const handleChangeCooldown = async (delta: number) => {
    const nextValue = Math.min(
      MAX_COOLDOWN,
      Math.max(MIN_COOLDOWN, settings.cooldown + delta),
    );
    if (nextValue === settings.cooldown) {
      return;
    }
    await applySettingsUpdate({
      ...settings,
      cooldown: nextValue,
    });
  };

  const handleChangeTasksPerPlayer = async (delta: number) => {
    const nextValue = Math.min(
      MAX_TASKS_PER_PLAYER,
      Math.max(MIN_TASKS_PER_PLAYER, settings.tasksPerPlayer + delta),
    );
    if (nextValue === settings.tasksPerPlayer) {
      return;
    }
    await applySettingsUpdate({
      ...settings,
      tasksPerPlayer: nextValue,
    });
  };

  const handleTogglePostIt = async () => {
    const enabling = !settings.postItEnabled;
    if (enabling) {
      setShowPostItCodes(true);
      setCodeDrafts({});
      await applySettingsUpdate({
        ...settings,
        postItEnabled: true,
        roomCodes: ensureRoomCodes(settings.rooms, settings.roomCodes),
      });
      return;
    }
    setShowPostItCodes(false);
    await applySettingsUpdate({
      ...settings,
      postItEnabled: false,
    });
  };

  const handleRegeneratePostItCodes = async () => {
    setCodeDrafts({});
    await applySettingsUpdate({
      ...settings,
      roomCodes: ensureRoomCodes(settings.rooms, {}),
    });
  };

  const handlePostItCodeChange = (roomName: string, raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 4);
    setCodeDrafts((prev) => ({ ...prev, [roomName]: cleaned }));
    if (cleaned.length === 4) {
      void applySettingsUpdate({
        ...settings,
        roomCodes: {
          ...settings.roomCodes,
          [roomName]: cleaned,
        },
      });
    }
  };

  const handleKick = async (target: Player) => {
    if (!isHost || target.is_host || kickingId) {
      return;
    }

    const previousPlayers = players;
    setActionError(null);
    setKickingId(target.id);
    onPlayersChange(players.filter((p) => p.id !== target.id));

    try {
      await kickPlayer(room.id, target.id);
    } catch (err) {
      onPlayersChange(previousPlayers);
      setActionError(
        err instanceof Error ? err.message : 'Errore rimozione giocatore',
      );
    } finally {
      setKickingId(null);
    }
  };

  const handleStartGame = async () => {
    if (!isHost || !canStart || isStarting) {
      return;
    }

    setActionError(null);
    setIsStarting(true);
    try {
      const snapshot = await startMatch(room);
      onSnapshotChange(snapshot);
    } catch (err) {
      console.error('[AmongOlo:Lobby] Errore avvio partita:', err);
      setActionError(
        err instanceof Error ? err.message : 'Errore avvio partita',
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleLeave = async () => {
    if (isLeaving) {
      return;
    }

    setActionError(null);
    setIsLeaving(true);
    try {
      await leaveRoom(room, playerId, players);
      onLeftRoom();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Errore uscita dalla stanza',
      );
      setIsLeaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-md mx-auto flex flex-col">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            CODICE STANZA
          </span>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            aria-label={`Copia codice stanza ${room.code}`}
            className="flex items-center gap-gutter-sm text-left rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <span className="font-code text-code-otp text-on-background tabular-nums">
              {room.code}
            </span>
            {copied ? (
              <Check
                className="w-5 h-5 text-success shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Copy
                className="w-5 h-5 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            )}
          </button>
        </div>

        <div className="flex items-center gap-gutter-md">
          <div className="flex flex-col items-end gap-gutter-xs">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              GIOCATORI
            </span>
            <span className="font-code text-headline-md text-on-surface tabular-nums">
              {players.length}
            </span>
          </div>

          <button
            type="button"
            disabled={isLeaving}
            onClick={() => void handleLeave()}
            aria-label="Esci dalla stanza"
            className="min-h-[44px] min-w-[44px] bg-surface hover:bg-surface-container border border-outline rounded flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
          >
            <LogOut className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-36 flex flex-col gap-gutter-xl">
        {displayedError && (
          <div
            role="alert"
            className="bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="font-body text-body-md text-on-surface">
              {displayedError}
            </span>
          </div>
        )}

        <section className="flex flex-col gap-gutter-md" aria-label="Giocatori connessi">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
              GIOCATORI
            </h2>
            {isRefreshing && (
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                SINCRONIZZAZIONE
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-gutter-sm">
            {players.map((player) => (
              <div
                key={player.id}
                className={`bg-surface border rounded px-gutter-md py-gutter-sm min-h-[56px] flex items-center justify-between gap-gutter-xs ${
                  player.id === playerId ? 'border-outline-focus' : 'border-outline'
                }`}
              >
                <div className="flex items-center gap-gutter-sm min-w-0">
                  <span
                    className="w-2 h-2 rounded-full bg-success shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-body text-body-md text-on-surface truncate">
                    {player.name}
                  </span>
                </div>

                {player.is_host ? (
                  <span className="font-code text-label-sm uppercase text-on-surface bg-surface-container border border-outline rounded-sm px-1.5 py-0.5 shrink-0">
                    HOST
                  </span>
                ) : isHost ? (
                  <button
                    type="button"
                    disabled={kickingId === player.id}
                    aria-label={`Rimuovi ${player.name}`}
                    onClick={() => void handleKick(player)}
                    className="min-h-[44px] min-w-[44px] -mr-2 bg-surface hover:bg-surface-container border border-outline hover:border-primary text-on-surface-variant hover:text-primary rounded flex items-center justify-center shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-gutter-md" aria-label="Stanze della casa">
          <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
            STANZE DELLA CASA
          </h2>

          <div className="flex flex-wrap gap-gutter-sm">
            {settings.rooms.map((roomName) =>
              isHost ? (
                <div
                  key={roomName}
                  className="min-h-[44px] pl-gutter-md pr-1 rounded border border-outline-focus bg-surface-container text-on-surface font-body text-body-md inline-flex items-center gap-gutter-xs"
                >
                  <span>{roomName}</span>
                  <button
                    type="button"
                    disabled={isUpdatingSettings || settings.rooms.length <= 1}
                    aria-label={`Rimuovi stanza ${roomName}`}
                    onClick={() => void handleRemoveRoom(roomName)}
                    className="min-h-[36px] min-w-[36px] rounded flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div
                  key={roomName}
                  className="min-h-[44px] px-gutter-md rounded border border-outline bg-surface text-on-surface font-body text-body-md inline-flex items-center"
                >
                  <span>{roomName}</span>
                </div>
              ),
            )}

            {isHost && !addingRoom && (
              <button
                type="button"
                disabled={isUpdatingSettings}
                onClick={() => {
                  setActionError(null);
                  setAddingRoom(true);
                }}
                className="min-h-[44px] px-gutter-md rounded border border-outline bg-background hover:bg-surface text-on-surface-variant hover:text-on-surface font-body text-body-md inline-flex items-center gap-gutter-xs transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Aggiungi</span>
              </button>
            )}
          </div>

          {isHost && addingRoom && (
            <form
              onSubmit={(event) => void handleAddRoomSubmit(event)}
              className="bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm"
              noValidate
            >
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  NUOVA STANZA
                </span>
                <input
                  ref={addRoomInputRef}
                  type="text"
                  maxLength={24}
                  autoComplete="off"
                  value={newRoomName}
                  placeholder="Es. Mansarda"
                  onChange={(event) => {
                    setActionError(null);
                    setNewRoomName(event.target.value);
                  }}
                  className="min-h-[56px] w-full bg-background border border-outline focus:border-outline-focus focus:ring-0 focus:outline-none rounded px-gutter-md font-body text-body-md text-on-surface placeholder:text-on-surface-variant transition-colors duration-state-change ease-state-change"
                />
              </label>

              <div className="grid grid-cols-2 gap-gutter-sm">
                <Button type="submit" variant="primary" size="compact">
                  AGGIUNGI
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  onClick={() => {
                    setNewRoomName('');
                    setAddingRoom(false);
                  }}
                >
                  ANNULLA
                </Button>
              </div>
            </form>
          )}
        </section>

        <section className="grid grid-cols-2 gap-gutter-sm" aria-label="Impostazioni partita">
          <div className="bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              IMPOSTORI
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={
                    isUpdatingSettings || settings.impostors <= MIN_IMPOSTORS
                  }
                  aria-label="Riduci impostori"
                  onClick={() => void handleChangeImpostors(-1)}
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Minus className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.impostors}
                </span>
                <button
                  type="button"
                  disabled={
                    isUpdatingSettings || settings.impostors >= maxAllowedImpostors
                  }
                  aria-label="Aumenta impostori"
                  onClick={() => void handleChangeImpostors(1)}
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span className="font-code text-headline-md text-on-surface tabular-nums min-h-[44px] flex items-center">
                {settings.impostors}
              </span>
            )}
            {players.length >= MIN_PLAYERS_TO_START &&
              settings.impostors > maxAllowedImpostors && (
                <span className="font-code text-label-sm uppercase text-primary tabular-nums">
                  MAX {maxAllowedImpostors} CON {players.length} GIOCATORI
                </span>
              )}
          </div>

          <div className="bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              COOLDOWN
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={
                    isUpdatingSettings || settings.cooldown <= MIN_COOLDOWN
                  }
                  aria-label="Riduci cooldown"
                  onClick={() => void handleChangeCooldown(-COOLDOWN_STEP)}
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Minus className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.cooldown}s
                </span>
                <button
                  type="button"
                  disabled={
                    isUpdatingSettings || settings.cooldown >= MAX_COOLDOWN
                  }
                  aria-label="Aumenta cooldown"
                  onClick={() => void handleChangeCooldown(COOLDOWN_STEP)}
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span className="font-code text-headline-md text-on-surface tabular-nums min-h-[44px] flex items-center">
                {settings.cooldown}s
              </span>
            )}
          </div>

          <div className="bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm col-span-2">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              TASK
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={
                    isUpdatingSettings ||
                    settings.tasksPerPlayer <= MIN_TASKS_PER_PLAYER
                  }
                  aria-label="Riduci numero task"
                  onClick={() => void handleChangeTasksPerPlayer(-1)}
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Minus className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.tasksPerPlayer}
                </span>
                <button
                  type="button"
                  disabled={
                    isUpdatingSettings ||
                    settings.tasksPerPlayer >= MAX_TASKS_PER_PLAYER
                  }
                  aria-label="Aumenta numero task"
                  onClick={() => void handleChangeTasksPerPlayer(1)}
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span className="font-code text-headline-md text-on-surface tabular-nums min-h-[44px] flex items-center">
                {settings.tasksPerPlayer}
              </span>
            )}
          </div>
        </section>

        {(isHost || settings.postItEnabled) && (
          <section
            className="bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-md"
            aria-label="Caccia al post-it"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
                  CACCIA AL POST-IT
                </h2>
                <span className="font-body text-body-md text-on-surface">
                  {isHost
                    ? 'Codici nascosti nelle stanze (senza NFC)'
                    : 'CACCIA AL POST-IT: ATTIVA'}
                </span>
              </div>

              {isHost && (
                <button
                  type="button"
                  disabled={isUpdatingSettings}
                  aria-pressed={settings.postItEnabled}
                  onClick={() => void handleTogglePostIt()}
                  className={`min-h-[44px] px-gutter-md rounded border font-code text-label-sm uppercase shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 ${
                    settings.postItEnabled
                      ? 'bg-success border-success text-on-success'
                      : 'bg-surface-container border-outline text-on-surface-variant'
                  }`}
                >
                  {settings.postItEnabled ? 'ATTIVA' : 'DISATTIVA'}
                </button>
              )}
            </div>

            {isHost && settings.postItEnabled && (
              <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-outline">
                <div className="grid grid-cols-2 gap-gutter-sm">
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => {
                      haptics.tap();
                      setShowPostItCodes((prev) => !prev);
                    }}
                  >
                    {showPostItCodes ? (
                      <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {showPostItCodes ? 'NASCONDI CODICI' : 'MOSTRA CODICI'}
                    </span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="compact"
                    disabled={isUpdatingSettings}
                    onClick={() => void handleRegeneratePostItCodes()}
                  >
                    <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>RIGENERA</span>
                  </Button>
                </div>

                {showPostItCodes && (
                  <div className="flex flex-col gap-gutter-sm pt-gutter-xs">
                    {settings.rooms.map((roomName) => {
                      const displayedCode =
                        codeDrafts[roomName] ?? settings.roomCodes[roomName] ?? '';
                      return (
                        <label
                          key={roomName}
                          className="flex items-center justify-between gap-gutter-md bg-background border border-outline rounded px-gutter-md py-gutter-xs"
                        >
                          <span className="font-body text-body-md text-on-surface truncate">
                            {roomName}
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={displayedCode}
                            placeholder="0000"
                            aria-label={`Codice post-it ${roomName}`}
                            onChange={(event) =>
                              handlePostItCodeChange(roomName, event.target.value)
                            }
                            onBlur={() => {
                              const draft = codeDrafts[roomName];
                              if (draft !== undefined && draft.length !== 4) {
                                setCodeDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[roomName];
                                  return next;
                                });
                              }
                            }}
                            className="min-h-[44px] w-24 bg-surface border border-outline focus:border-outline-focus focus:ring-0 focus:outline-none rounded px-gutter-sm font-code text-headline-md text-center text-on-background tabular-nums transition-colors duration-state-change ease-state-change"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="fixed bottom-0 inset-x-0 z-20 bg-background border-t border-outline">
        <div className="max-w-md mx-auto px-page-margin py-gutter-md flex flex-col gap-gutter-sm">
          {isHost ? (
            <>
              {!canStart && (
                <p className="font-code text-label-sm uppercase text-on-surface-variant text-center tabular-nums">
                  MINIMO {MIN_PLAYERS_TO_START} GIOCATORI PER AVVIARE ({players.length}/
                  {MIN_PLAYERS_TO_START})
                </p>
              )}
              <Button
                variant="primary"
                disabled={!canStart || isStarting || isUpdatingSettings}
                onClick={() => void handleStartGame()}
              >
                {isStarting ? 'AVVIO IN CORSO' : 'AVVIA PARTITA'}
              </Button>
            </>
          ) : (
            <div className="min-h-[56px] w-full bg-surface border border-outline rounded px-gutter-lg py-gutter-md flex items-center justify-center">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                IN ATTESA DELL&apos;HOST
              </span>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}

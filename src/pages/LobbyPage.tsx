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
  Share2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import { buildRoomInviteUrl, copyTextToClipboard } from '@/lib/inviteLink';
import {
  kickPlayer,
  leaveRoom,
  startMatch,
  updateRoomSettings,
  type RoomSnapshot,
} from '@/lib/roomService';
import {
  MINIGAMES,
  isMinigameEnabled,
  type MinigameCategory,
  type MinigameDefinition,
} from '@/minigames/registry';
import {
  COOLDOWN_STEP,
  MAX_COOLDOWN,
  MAX_SABOTAGE_COOLDOWN,
  MAX_SABOTAGE_DURATION,
  MAX_TASKS_PER_PLAYER,
  MIN_COOLDOWN,
  MIN_IMPOSTORS,
  MIN_PLAYERS_TO_START,
  MIN_SABOTAGE_COOLDOWN,
  MIN_SABOTAGE_DURATION,
  MIN_TASKS_PER_PLAYER,
  SABOTAGE_COOLDOWN_STEP,
  SABOTAGE_DURATION_STEP,
  ensureRoomCodes,
  getMaxImpostorsForPlayers,
  type Player,
  type Room,
  type RoomSettings,
} from '@/types';

const TASK_CATEGORY_SECTIONS: ReadonlyArray<{
  key: MinigameCategory;
  label: string;
}> = [
  { key: 'CLASSIC', label: 'CLASSICI' },
  { key: 'PHONE', label: 'TELEFONO & SENSORI' },
  { key: 'IRL', label: 'VITA REALE' },
];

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
  const [linkCopied, setLinkCopied] = useState(false);
  const [addingRoom, setAddingRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);
  const [optimisticSettings, setOptimisticSettings] =
    useState<RoomSettings | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [showPostItCodes, setShowPostItCodes] = useState(false);
  const [codeDrafts, setCodeDrafts] = useState<Record<string, string>>({});

  const copyTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);
  const addRoomInputRef = useRef<HTMLInputElement | null>(null);
  // Latest desired settings (optimistic), readable synchronously by rapid clicks
  const latestSettingsRef = useRef<RoomSettings>(room.settings);
  const savingSettingsRef = useRef(false);
  const queuedSettingsRef = useRef<RoomSettings | null>(null);

  const currentPlayer = players.find((p) => p.id === playerId) ?? null;
  const isHost = room.host_id === playerId || Boolean(currentPlayer?.is_host);
  const canStart = players.length >= MIN_PLAYERS_TO_START;
  const maxAllowedImpostors = getMaxImpostorsForPlayers(players.length);
  const settings = optimisticSettings ?? room.settings;
  const activeMinigameCount = MINIGAMES.filter((m) =>
    isMinigameEnabled(m, settings),
  ).length;
  const enabledMinigames = MINIGAMES.filter((m) =>
    isMinigameEnabled(m, settings),
  );
  const displayedError = actionError ?? syncError;

  useEffect(() => {
    if (!savingSettingsRef.current) {
      latestSettingsRef.current = room.settings;
    }
  }, [room.settings]);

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
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
    };
  }, []);

  const handleCopyCode = async () => {
    const copiedOk = await copyTextToClipboard(room.code);
    if (!copiedOk) {
      setActionError('Impossibile copiare il codice stanza');
      return;
    }
    setCopied(true);
    haptics.tap();
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
  };

  const handleShareInviteLink = async () => {
    setActionError(null);
    const inviteUrl = buildRoomInviteUrl(room.code);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'AmongOlo',
          text: `Entra nella mia stanza AmongOlo (${room.code})`,
          url: inviteUrl,
        });
        haptics.tap();
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall back to clipboard copy when Web Share is unavailable/blocked
      }
    }

    const copiedOk = await copyTextToClipboard(inviteUrl);
    if (copiedOk) {
      setLinkCopied(true);
      haptics.tap();
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
      linkCopyTimerRef.current = window.setTimeout(() => {
        setLinkCopied(false);
      }, 2000);
    } else {
      setActionError('Impossibile copiare il link di invito');
    }
  };

  const applySettingsUpdate = async (nextSettings: RoomSettings) => {
    if (!isHost) {
      return;
    }

    setActionError(null);
    latestSettingsRef.current = nextSettings;
    setOptimisticSettings(nextSettings);

    // A save is already in flight: queue the latest value, it will be sent next
    if (savingSettingsRef.current) {
      queuedSettingsRef.current = nextSettings;
      return;
    }

    const previousRoom = room;
    savingSettingsRef.current = true;
    setIsUpdatingSettings(true);

    let toSave: RoomSettings | null = nextSettings;
    let lastSaved: Room | null = null;
    try {
      while (toSave) {
        queuedSettingsRef.current = null;
        lastSaved = await updateRoomSettings(room.id, toSave);
        toSave = queuedSettingsRef.current;
      }
      if (lastSaved) {
        latestSettingsRef.current = lastSaved.settings;
        onRoomChange(lastSaved);
      }
    } catch (err) {
      queuedSettingsRef.current = null;
      const fallback = lastSaved ?? previousRoom;
      latestSettingsRef.current = fallback.settings;
      onRoomChange(fallback);
      setActionError(
        err instanceof Error ? err.message : 'Errore salvataggio impostazioni',
      );
    } finally {
      savingSettingsRef.current = false;
      setOptimisticSettings(null);
      setIsUpdatingSettings(false);
    }
  };

  const handleAddRoomSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const current = latestSettingsRef.current;
    const trimmed = newRoomName.trim();
    if (!trimmed) {
      setActionError('Inserisci il nome della stanza');
      return;
    }

    const duplicate = current.rooms.some(
      (name) => name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setActionError('Stanza già presente in elenco');
      return;
    }

    setNewRoomName('');
    setAddingRoom(false);
    const nextRooms = [...current.rooms, trimmed];
    const nextCodes = current.postItEnabled
      ? ensureRoomCodes(nextRooms, current.roomCodes)
      : current.roomCodes;
    await applySettingsUpdate({
      ...current,
      rooms: nextRooms,
      roomCodes: nextCodes,
    });
  };

  const handleRemoveRoom = async (roomName: string) => {
    const current = latestSettingsRef.current;
    if (current.rooms.length <= 1) {
      setActionError('Serve almeno una stanza attiva');
      return;
    }

    const nextRooms = current.rooms.filter((item) => item !== roomName);
    const nextCodes = current.postItEnabled
      ? ensureRoomCodes(nextRooms, current.roomCodes)
      : current.roomCodes;
    await applySettingsUpdate({
      ...current,
      rooms: nextRooms,
      roomCodes: nextCodes,
    });
  };

  const handleChangeImpostors = async (delta: number) => {
    const current = latestSettingsRef.current;
    const nextValue = Math.min(
      maxAllowedImpostors,
      Math.max(MIN_IMPOSTORS, current.impostors + delta),
    );
    if (nextValue === current.impostors) {
      return;
    }
    await applySettingsUpdate({
      ...current,
      impostors: nextValue,
    });
  };

  const handleChangeCooldown = async (delta: number) => {
    const current = latestSettingsRef.current;
    const nextValue = Math.min(
      MAX_COOLDOWN,
      Math.max(MIN_COOLDOWN, current.cooldown + delta),
    );
    if (nextValue === current.cooldown) {
      return;
    }
    await applySettingsUpdate({
      ...current,
      cooldown: nextValue,
    });
  };

  const handleChangeSabotageCooldown = async (delta: number) => {
    const current = latestSettingsRef.current;
    const nextValue = Math.min(
      MAX_SABOTAGE_COOLDOWN,
      Math.max(MIN_SABOTAGE_COOLDOWN, current.sabotageCooldown + delta),
    );
    if (nextValue === current.sabotageCooldown) {
      return;
    }
    await applySettingsUpdate({
      ...current,
      sabotageCooldown: nextValue,
    });
  };

  const handleChangeSabotageDuration = async (delta: number) => {
    const current = latestSettingsRef.current;
    const nextValue = Math.min(
      MAX_SABOTAGE_DURATION,
      Math.max(MIN_SABOTAGE_DURATION, current.sabotageDuration + delta),
    );
    if (nextValue === current.sabotageDuration) {
      return;
    }
    await applySettingsUpdate({
      ...current,
      sabotageDuration: nextValue,
    });
  };

  const handleChangeTasksPerPlayer = async (delta: number) => {
    const current = latestSettingsRef.current;
    const nextValue = Math.min(
      MAX_TASKS_PER_PLAYER,
      Math.max(MIN_TASKS_PER_PLAYER, current.tasksPerPlayer + delta),
    );
    if (nextValue === current.tasksPerPlayer) {
      return;
    }
    await applySettingsUpdate({
      ...current,
      tasksPerPlayer: nextValue,
    });
  };

  const handleToggleMinigame = async (def: MinigameDefinition) => {
    const current = latestSettingsRef.current;
    const enabledNow = isMinigameEnabled(def, current);
    const currentActiveCount = MINIGAMES.filter((m) =>
      isMinigameEnabled(m, current),
    ).length;

    if (enabledNow && currentActiveCount <= 1) {
      haptics.error();
      setActionError('Serve almeno una task attiva');
      return;
    }

    haptics.tap();
    if (def.requiresPostItCode) {
      if (!enabledNow) {
        setShowPostItCodes(true);
        setCodeDrafts({});
        await applySettingsUpdate({
          ...current,
          postItEnabled: true,
          disabledMinigames: current.disabledMinigames.filter(
            (id) => id !== def.id,
          ),
          roomCodes: ensureRoomCodes(current.rooms, current.roomCodes),
        });
        return;
      }
      setShowPostItCodes(false);
      await applySettingsUpdate({
        ...current,
        postItEnabled: false,
      });
      return;
    }

    const nextDisabled = enabledNow
      ? [...current.disabledMinigames, def.id]
      : current.disabledMinigames.filter((id) => id !== def.id);
    await applySettingsUpdate({
      ...current,
      disabledMinigames: nextDisabled,
    });
  };

  const handleTogglePostIt = async () => {
    const postItDef = MINIGAMES.find((m) => m.requiresPostItCode);
    if (!postItDef) {
      return;
    }
    await handleToggleMinigame(postItDef);
  };

  const handleRegeneratePostItCodes = async () => {
    const current = latestSettingsRef.current;
    setCodeDrafts({});
    await applySettingsUpdate({
      ...current,
      roomCodes: ensureRoomCodes(current.rooms, {}),
    });
  };

  const handlePostItCodeChange = (roomName: string, raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 4);
    setCodeDrafts((prev) => ({ ...prev, [roomName]: cleaned }));
    if (cleaned.length === 4) {
      const current = latestSettingsRef.current;
      void applySettingsUpdate({
        ...current,
        roomCodes: {
          ...current.roomCodes,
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
      <header className="px-page-margin pt-gutter-lg pb-gutter-md border-b border-outline flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-md">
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
        </div>

        <Button
          type="button"
          variant="secondary"
          size="compact"
          onClick={() => void handleShareInviteLink()}
        >
          {linkCopied ? (
            <>
              <Check className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
              <span>LINK INVITO COPIATO</span>
            </>
          ) : (
            <>
              <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CONDIVIDI LINK INVITO</span>
            </>
          )}
        </Button>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-gutter-xl flex flex-col gap-gutter-xl">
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
                    disabled={settings.rooms.length <= 1}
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
                  disabled={settings.impostors <= MIN_IMPOSTORS}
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
                  disabled={settings.impostors >= maxAllowedImpostors}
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
              TASK
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={settings.tasksPerPlayer <= MIN_TASKS_PER_PLAYER}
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
                  disabled={settings.tasksPerPlayer >= MAX_TASKS_PER_PLAYER}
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

          <div className="bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              COOLDOWN KILL
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={settings.cooldown <= MIN_COOLDOWN}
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
                  disabled={settings.cooldown >= MAX_COOLDOWN}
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

          <div className="bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              CD SABOTAGGIO
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={settings.sabotageCooldown <= MIN_SABOTAGE_COOLDOWN}
                  aria-label="Riduci cooldown sabotaggio"
                  onClick={() =>
                    void handleChangeSabotageCooldown(-SABOTAGE_COOLDOWN_STEP)
                  }
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Minus className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.sabotageCooldown}s
                </span>
                <button
                  type="button"
                  disabled={settings.sabotageCooldown >= MAX_SABOTAGE_COOLDOWN}
                  aria-label="Aumenta cooldown sabotaggio"
                  onClick={() =>
                    void handleChangeSabotageCooldown(SABOTAGE_COOLDOWN_STEP)
                  }
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span className="font-code text-headline-md text-on-surface tabular-nums min-h-[44px] flex items-center">
                {settings.sabotageCooldown}s
              </span>
            )}
          </div>

          <div className="bg-surface border border-outline rounded px-gutter-sm py-gutter-md flex flex-col gap-gutter-sm col-span-2">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              DURATA SABOTAGGIO
            </span>
            {isHost ? (
              <div className="flex items-center justify-between gap-gutter-xs">
                <button
                  type="button"
                  disabled={settings.sabotageDuration <= MIN_SABOTAGE_DURATION}
                  aria-label="Riduci durata sabotaggio"
                  onClick={() =>
                    void handleChangeSabotageDuration(-SABOTAGE_DURATION_STEP)
                  }
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Minus className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.sabotageDuration}s
                </span>
                <button
                  type="button"
                  disabled={settings.sabotageDuration >= MAX_SABOTAGE_DURATION}
                  aria-label="Aumenta durata sabotaggio"
                  onClick={() =>
                    void handleChangeSabotageDuration(SABOTAGE_DURATION_STEP)
                  }
                  className="min-h-[44px] min-w-[44px] bg-surface-container hover:bg-background border border-outline rounded flex items-center justify-center text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span className="font-code text-headline-md text-on-surface tabular-nums min-h-[44px] flex items-center">
                {settings.sabotageDuration}s
              </span>
            )}
          </div>
        </section>

        <section
          className="bg-surface border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-md"
          aria-label="Task attive"
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
              TASK ATTIVE
            </h2>
            <span className="font-code text-label-sm uppercase text-on-surface tabular-nums">
              {activeMinigameCount}/{MINIGAMES.length}
            </span>
          </div>

          {isHost ? (
            <div className="flex flex-col gap-gutter-md">
              {TASK_CATEGORY_SECTIONS.map((section) => {
                const items = MINIGAMES.filter(
                  (m) => m.category === section.key,
                );
                if (items.length === 0) {
                  return null;
                }
                return (
                  <div key={section.key} className="flex flex-col gap-gutter-xs">
                    <span className="font-code text-label-sm uppercase text-on-surface-variant">
                      {section.label}
                    </span>
                    <div className="flex flex-col gap-gutter-xs">
                      {items.map((def) => {
                        const enabled = isMinigameEnabled(def, settings);
                        return (
                          <div
                            key={def.id}
                            className="min-h-[44px] bg-background border border-outline rounded px-gutter-md py-gutter-xs flex items-center justify-between gap-gutter-sm"
                          >
                            <span
                              className={`font-body text-body-md truncate ${
                                enabled
                                  ? 'text-on-surface'
                                  : 'text-on-surface-variant'
                              }`}
                            >
                              {def.title}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              aria-label={def.title}
                              onClick={() => void handleToggleMinigame(def)}
                              className={`min-h-[44px] px-gutter-md rounded border font-code text-label-sm uppercase shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                enabled
                                  ? 'bg-success border-success text-on-success'
                                  : 'bg-surface-container border-outline text-on-surface-variant'
                              }`}
                            >
                              {enabled ? 'ON' : 'OFF'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-gutter-sm">
              {enabledMinigames.map((def) => (
                <span
                  key={def.id}
                  className="min-h-[44px] px-gutter-md rounded border border-outline bg-background text-on-surface font-body text-body-md inline-flex items-center"
                >
                  {def.title}
                </span>
              ))}
            </div>
          )}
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
                  role="switch"
                  aria-checked={settings.postItEnabled}
                  aria-label="Caccia al post-it"
                  onClick={() => void handleTogglePostIt()}
                  className={`min-h-[44px] px-gutter-md rounded border font-code text-label-sm uppercase shrink-0 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 ${
                    settings.postItEnabled
                      ? 'bg-success border-success text-on-success'
                      : 'bg-surface-container border-outline text-on-surface-variant'
                  }`}
                >
                  {settings.postItEnabled ? 'ON' : 'OFF'}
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

      <footer className="sticky bottom-0 z-20 w-full bg-background border-t border-outline">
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
                disabled={
                  !canStart ||
                  activeMinigameCount === 0 ||
                  isStarting ||
                  isUpdatingSettings
                }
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

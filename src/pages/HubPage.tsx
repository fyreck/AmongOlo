import { AlertTriangle, LogOut, Monitor } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { Player, Room } from '@/types';

interface HubPageProps {
  room: Room;
  players: Player[];
  isRefreshing: boolean;
  syncError: string | null;
  onExit: () => void;
}

export function HubPage({
  room,
  players,
  isRefreshing,
  syncError,
  onExit,
}: HubPageProps) {
  const { settings } = room;

  return (
    <div className="min-h-screen w-full max-w-7xl mx-auto px-gutter-lg md:px-gutter-xl py-gutter-lg flex flex-col justify-between gap-gutter-xl">
      <header className="w-full flex flex-wrap items-center justify-between gap-gutter-lg border-b border-outline pb-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center gap-gutter-sm">
            <Monitor
              className="w-5 h-5 text-on-surface-variant shrink-0"
              aria-hidden="true"
            />
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              HUB TAVOLO
            </span>
          </div>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-background uppercase">
            FASE {room.status}
          </h1>
        </div>

        <div className="flex items-center gap-gutter-md">
          <div className="bg-surface border border-outline rounded-md px-gutter-lg py-gutter-md flex flex-col items-end gap-gutter-xs">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              STANZA
            </span>
            <span className="font-code text-code-otp text-on-background tabular-nums">
              {room.code}
            </span>
          </div>

          <div className="w-auto">
            <Button variant="secondary" onClick={onExit} className="w-auto">
              <LogOut className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
              <span>CHIUDI HUB</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col gap-gutter-xl">
        {syncError && (
          <div
            role="alert"
            className="bg-surface border border-primary rounded p-gutter-md flex items-center gap-gutter-sm"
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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
          <section className="lg:col-span-2 bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between gap-gutter-md">
              <h2 className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
                GIOCATORI CONNESSI: {players.length}
              </h2>
              {isRefreshing && (
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  SINCRONIZZAZIONE
                </span>
              )}
            </div>

            {players.length === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">
                Nessun giocatore connesso nella stanza.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-sm">
                {players.map((player) => (
                  <div
                    key={player.id}
                    className="bg-background border border-outline rounded px-gutter-md py-gutter-md flex items-center justify-between gap-gutter-xs"
                  >
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full bg-success shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-body text-body-md text-on-surface truncate">
                        {player.name}
                      </span>
                    </div>
                    {player.is_host && (
                      <span className="font-code text-label-sm uppercase text-on-surface bg-surface-container border border-outline rounded-sm px-1.5 py-0.5 shrink-0">
                        HOST
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
            <h2 className="font-code text-label-sm uppercase text-on-surface-variant">
              CONFIGURAZIONE STANZA
            </h2>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="bg-background border border-outline rounded p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  IMPOSTORI
                </span>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.impostors}
                </span>
              </div>

              <div className="bg-background border border-outline rounded p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-code text-label-sm uppercase text-on-surface-variant">
                  COOLDOWN
                </span>
                <span className="font-code text-headline-md text-on-surface tabular-nums">
                  {settings.cooldown}s
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <span className="font-code text-label-sm uppercase text-on-surface-variant">
                STANZE DELLA CASA
              </span>
              <div className="flex flex-wrap gap-gutter-sm">
                {settings.rooms.map((roomName) => (
                  <span
                    key={roomName}
                    className="min-h-[44px] px-gutter-md rounded border border-outline bg-background text-on-surface font-body text-body-md inline-flex items-center"
                  >
                    {roomName}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="w-full pt-gutter-md border-t border-outline flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex items-center gap-gutter-md">
          <span
            className="w-3 h-3 rounded-full bg-success shrink-0"
            aria-hidden="true"
          />
          <span className="font-display text-display-lg-mobile uppercase text-on-background tabular-nums">
            {room.status === 'LOBBY'
              ? `IN ATTESA IN LOBBY • ${players.length} GIOCATORI`
              : `FASE ${room.status} • ${players.length} GIOCATORI`}
          </span>
        </div>

        <div className="min-h-[56px] bg-surface border border-outline rounded px-gutter-lg py-gutter-sm flex items-center">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            CONSOLE SOLA LETTURA
          </span>
        </div>
      </footer>
    </div>
  );
}

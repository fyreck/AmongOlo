import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Download, Gamepad2, Link2, Monitor } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { OtpCodeInput } from '@/components/ui/OtpCodeInput';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { haptics } from '@/lib/haptics';
import {
  createRoomWithHost,
  joinRoomAsHub,
  joinRoomAsPlayer,
  type RoomSnapshot,
} from '@/lib/roomService';
import { saveNickname } from '@/lib/storage';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { SessionMode } from '@/types';

interface HomePageProps {
  playerId: string;
  initialNickname: string;
  inviteRoomCode?: string | null;
  notice: string | null;
  onDismissNotice: () => void;
  onSessionReady: (
    snapshot: RoomSnapshot,
    mode: SessionMode,
    nickname?: string,
  ) => void;
  onOpenTestMode: () => void;
}

export function HomePage({
  playerId,
  initialNickname,
  inviteRoomCode = null,
  notice,
  onDismissNotice,
  onSessionReady,
  onOpenTestMode,
}: HomePageProps) {
  const [roomCode, setRoomCode] = useState(() => inviteRoomCode ?? '');
  const [nickname, setNickname] = useState(initialNickname);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'join' | 'create' | 'hub' | null>(
    null,
  );
  const [hubModalOpen, setHubModalOpen] = useState(false);
  const [hubCode, setHubCode] = useState('');
  const [hubError, setHubError] = useState<string | null>(null);
  const [iosInstallModalOpen, setIosInstallModalOpen] = useState(false);

  const { isStandalone, canInstallPrompt, isIosInstallable, promptInstall } =
    usePwaInstall();

  const nicknameInputRef = useRef<HTMLInputElement | null>(null);
  const isBusy = busyAction !== null;

  useEffect(() => {
    if (!inviteRoomCode) {
      return;
    }
    setRoomCode(inviteRoomCode);
    if (!nicknameInputRef.current?.value.trim()) {
      nicknameInputRef.current?.focus();
    }
  }, [inviteRoomCode]);

  const displayedError = error ?? notice;

  const clearFeedback = () => {
    if (error) {
      setError(null);
    }
    if (notice) {
      onDismissNotice();
    }
  };

  const handleJoin = async (event: FormEvent) => {
    event.preventDefault();
    clearFeedback();

    const code = roomCode.trim().toUpperCase();
    const trimmedName = nickname.trim();

    if (code.length !== 4) {
      haptics.error();
      setError('Inserisci un codice stanza di 4 caratteri');
      return;
    }

    if (!trimmedName) {
      haptics.error();
      setError('Inserisci il tuo nickname');
      nicknameInputRef.current?.focus();
      return;
    }

    setBusyAction('join');
    try {
      saveNickname(trimmedName);
      const snapshot = await joinRoomAsPlayer(code, playerId, trimmedName);
      onSessionReady(snapshot, 'PLAYER', trimmedName);
    } catch (err) {
      haptics.error();
      setError(
        err instanceof Error ? err.message : 'Errore ingresso in partita',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateRoom = async () => {
    clearFeedback();

    const trimmedName = nickname.trim();
    if (!trimmedName) {
      haptics.error();
      setError('Inserisci il tuo nickname prima di creare la stanza');
      nicknameInputRef.current?.focus();
      return;
    }

    setBusyAction('create');
    try {
      saveNickname(trimmedName);
      const snapshot = await createRoomWithHost(playerId, trimmedName);
      onSessionReady(snapshot, 'PLAYER', trimmedName);
    } catch (err) {
      haptics.error();
      setError(
        err instanceof Error ? err.message : 'Errore creazione stanza',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const openHubWithCode = async (targetCode: string) => {
    const normalized = targetCode.trim().toUpperCase();
    if (normalized.length !== 4) {
      haptics.error();
      setHubError('Inserisci un codice stanza di 4 caratteri');
      return;
    }

    setHubError(null);
    setBusyAction('hub');
    try {
      const snapshot = await joinRoomAsHub(normalized);
      setHubModalOpen(false);
      onSessionReady(snapshot, 'HUB');
    } catch (err) {
      haptics.error();
      setHubError(
        err instanceof Error ? err.message : 'Errore connessione Hub',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenHubClick = () => {
    clearFeedback();
    setHubError(null);
    const code = roomCode.trim().toUpperCase();
    if (code.length === 4) {
      void openHubWithCode(code);
      return;
    }
    setHubCode(code);
    setHubModalOpen(true);
  };

  const handleHubFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void openHubWithCode(hubCode);
  };

  return (
    <div className="min-h-screen w-full max-w-md mx-auto px-page-margin py-gutter-xl flex flex-col justify-between gap-section">
      <header className="pt-gutter-md flex flex-col items-center text-center gap-gutter-xs">
        <h1 className="font-display text-display-lg-mobile text-on-background">
          AmongOlo
        </h1>
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          LIVE STEALTH GAME
        </span>
      </header>

      <main className="flex flex-col gap-gutter-lg w-full">
        {!isSupabaseConfigured && (
          <div
            role="alert"
            className="w-full bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertTriangle
              className="w-5 h-5 text-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <span className="font-code text-label-sm uppercase text-on-surface">
                SUPABASE NON CONFIGURATO
              </span>
              <span className="font-body text-body-md text-on-surface-variant">
                Imposta VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY in .env
              </span>
            </div>
          </div>
        )}

        {inviteRoomCode && !displayedError && (
          <div
            role="status"
            className="w-full bg-surface border border-success rounded p-gutter-md flex items-start gap-gutter-sm"
          >
            <Link2
              className="w-5 h-5 text-success shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <span className="font-code text-label-sm uppercase text-success">
                INVITO STANZA {inviteRoomCode}
              </span>
              <span className="font-body text-body-md text-on-surface-variant">
                Inserisci il tuo nickname per entrare in lobby
              </span>
            </div>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="w-full bg-surface border border-primary rounded p-gutter-md flex items-start gap-gutter-sm"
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

        <form onSubmit={handleJoin} className="flex flex-col gap-gutter-lg w-full" noValidate>
          <OtpCodeInput
            value={roomCode}
            onChange={(next) => {
              clearFeedback();
              setRoomCode(next);
            }}
            disabled={isBusy}
            legend="CODICE STANZA"
            idPrefix="home-otp"
          />

          <label className="flex flex-col gap-gutter-sm w-full">
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              IL TUO NICKNAME
            </span>
            <input
              ref={nicknameInputRef}
              type="text"
              name="nickname"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={20}
              disabled={isBusy}
              value={nickname}
              placeholder="Es. Ombra_04"
              onChange={(event) => {
                clearFeedback();
                setNickname(event.target.value);
              }}
              className="min-h-[56px] w-full bg-surface border border-outline focus:border-outline-focus focus:ring-0 focus:outline-none rounded px-gutter-md font-body text-body-md text-on-surface placeholder:text-on-surface-variant transition-colors duration-state-change ease-state-change disabled:opacity-40"
            />
          </label>

          <Button
            type="submit"
            variant="primary"
            disabled={isBusy || !isSupabaseConfigured}
          >
            {busyAction === 'join' ? 'CONNESSIONE IN CORSO' : 'ENTRA IN PARTITA'}
          </Button>
        </form>
      </main>

      <footer className="flex flex-col gap-gutter-lg pb-gutter-sm w-full">
        <div className="w-full border-t border-outline" role="separator" />

        <div className="flex flex-col gap-gutter-md w-full">
          <Button
            variant="secondary"
            disabled={isBusy || !isSupabaseConfigured}
            onClick={() => void handleCreateRoom()}
          >
            {busyAction === 'create' ? 'CREAZIONE STANZA' : 'CREA NUOVA STANZA'}
          </Button>

          <Button
            variant="secondary"
            disabled={isBusy || !isSupabaseConfigured}
            onClick={handleOpenHubClick}
          >
            <Monitor
              className="w-5 h-5 text-on-surface-variant shrink-0"
              aria-hidden="true"
            />
            <span>{busyAction === 'hub' ? 'APERTURA HUB' : 'APRI HUB TAVOLO'}</span>
          </Button>

          <Button
            variant="secondary"
            disabled={isBusy}
            onClick={() => {
              haptics.tap();
              onOpenTestMode();
            }}
          >
            <Gamepad2
              className="w-5 h-5 text-on-surface-variant shrink-0"
              aria-hidden="true"
            />
            <span>TESTA MINI-GIOCHI</span>
          </Button>

          {!isStandalone && (canInstallPrompt || isIosInstallable) && (
            <Button
              variant="secondary"
              disabled={isBusy}
              onClick={() => {
                haptics.tap();
                if (canInstallPrompt) {
                  void promptInstall();
                  return;
                }
                setIosInstallModalOpen(true);
              }}
            >
              <Download
                className="w-5 h-5 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
              <span>INSTALLA APP</span>
            </Button>
          )}
        </div>
      </footer>

      {hubModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hub-dialog-title"
          className="fixed inset-0 z-30 bg-background flex items-center justify-center px-page-margin"
        >
          <div className="w-full max-w-md bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-gutter-xs">
              <h2
                id="hub-dialog-title"
                className="font-headline text-headline-md text-on-surface"
              >
                Hub Tavolo
              </h2>
              <p className="font-code text-label-sm uppercase text-on-surface-variant">
                MODALITÀ SOLA LETTURA
              </p>
            </header>

            <form onSubmit={handleHubFormSubmit} className="flex flex-col gap-gutter-lg" noValidate>
              <OtpCodeInput
                value={hubCode}
                onChange={(next) => {
                  setHubError(null);
                  setHubCode(next);
                }}
                disabled={isBusy}
                legend="CODICE STANZA"
                idPrefix="hub-otp"
              />

              {hubError && (
                <div
                  role="alert"
                  className="bg-background border border-primary rounded p-gutter-sm flex items-center gap-gutter-sm"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-body text-body-md text-on-surface">
                    {hubError}
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-gutter-sm">
                <Button type="submit" variant="primary" disabled={isBusy}>
                  {busyAction === 'hub' ? 'CONNESSIONE IN CORSO' : 'CONNETTI HUB'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isBusy}
                  onClick={() => {
                    setHubError(null);
                    setHubModalOpen(false);
                  }}
                >
                  ANNULLA
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {iosInstallModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-dialog-title"
          className="fixed inset-0 z-30 bg-background flex items-center justify-center px-page-margin"
        >
          <div className="w-full max-w-md bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-gutter-xs">
              <h2
                id="ios-install-dialog-title"
                className="font-headline text-headline-md text-on-surface"
              >
                Installa AmongOlo
              </h2>
              <p className="font-code text-label-sm uppercase text-on-surface-variant">
                IOS / SAFARI
              </p>
            </header>

            <ol className="flex flex-col gap-gutter-sm font-body text-body-md text-on-surface list-decimal list-inside">
              <li>
                Tocca <span className="font-code text-on-background">Condividi</span> nella barra di Safari.
              </li>
              <li>
                Seleziona{' '}
                <span className="font-code text-on-background">
                  Aggiungi alla schermata Home
                </span>
                .
              </li>
              <li>
                Conferma con <span className="font-code text-on-background">Aggiungi</span> in alto a destra.
              </li>
            </ol>

            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                haptics.tap();
                setIosInstallModalOpen(false);
              }}
            >
              CHIUDI
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

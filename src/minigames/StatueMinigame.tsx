import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SilentHoldFallback } from '@/components/minigames/SilentHoldFallback';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

interface DeviceMotionPermissionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const STATUE_POSES = [
  'Schiena al muro con le braccia larghe e lo sguardo fisso avanti.',
  'In piedi con una mano sulla testa e l’altra dietro la schiena.',
  'Accovacciato o seduto a terra immobile tenendo il telefono davanti a te.',
  'Gamba sinistra leggermente sollevata appoggiandoti al muro o al tavolo.',
  'Braccia incrociate al petto con mento alto, fermo come una guardia.',
  'Mano destra sul cuore e braccio sinistro teso lungo il fianco.',
] as const;

const PREP_DURATION_MS = 2000;
const SCAN_DURATION_MS = 7000;
const SOFT_DELTA_THRESHOLD = 3.5;
const HARD_DELTA_THRESHOLD = 6.0;

function pickPoseIndex(taskId: string | undefined): number {
  const source = taskId ?? 'statue-default';
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return hash % STATUE_POSES.length;
}

type StatuePhase = 'idle' | 'prep' | 'scanning' | 'failed' | 'manual' | 'done';

export function StatueMinigame({ onComplete, context }: MinigameProps) {
  const [poseOffset, setPoseOffset] = useState(0);
  const [phase, setPhase] = useState<StatuePhase>('idle');
  const [remainingMs, setRemainingMs] = useState(SCAN_DURATION_MS);

  const phaseRef = useRef<StatuePhase>('idle');
  const completedRef = useRef(false);
  const sensorDetectedRef = useRef(false);
  const prevAccRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const consecutiveSpikesRef = useRef(0);
  const phaseStartRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const poseIdx = (pickPoseIndex(context?.taskId) + poseOffset) % STATUE_POSES.length;
  const currentPose = STATUE_POSES[poseIdx];

  const updatePhase = (next: StatuePhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== 'prep' && phase !== 'scanning') {
      return;
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity ?? event.acceleration;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) {
        return;
      }
      sensorDetectedRef.current = true;

      if (phaseRef.current !== 'scanning' || completedRef.current) {
        prevAccRef.current = { x: acc.x, y: acc.y, z: acc.z };
        return;
      }

      const prev = prevAccRef.current;
      prevAccRef.current = { x: acc.x, y: acc.y, z: acc.z };
      if (!prev) {
        return;
      }

      const delta =
        Math.abs(acc.x - prev.x) +
        Math.abs(acc.y - prev.y) +
        Math.abs(acc.z - prev.z);

      if (delta > HARD_DELTA_THRESHOLD) {
        consecutiveSpikesRef.current = 0;
        haptics.minigameError();
        updatePhase('failed');
        return;
      }

      if (delta > SOFT_DELTA_THRESHOLD) {
        consecutiveSpikesRef.current += 1;
        if (consecutiveSpikesRef.current >= 2) {
          consecutiveSpikesRef.current = 0;
          haptics.minigameError();
          updatePhase('failed');
        }
      } else {
        consecutiveSpikesRef.current = 0;
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'prep' && phase !== 'scanning') {
      return;
    }

    phaseStartRef.current = performance.now();

    const loop = (now: number) => {
      if (completedRef.current) {
        return;
      }
      const elapsed = now - phaseStartRef.current;

      if (phaseRef.current === 'prep') {
        const left = Math.max(0, PREP_DURATION_MS - elapsed);
        setRemainingMs(left);
        if (elapsed >= PREP_DURATION_MS) {
          if (!sensorDetectedRef.current) {
            updatePhase('manual');
            return;
          }
          consecutiveSpikesRef.current = 0;
          prevAccRef.current = null;
          phaseStartRef.current = now;
          haptics.minigameStep();
          updatePhase('scanning');
          setRemainingMs(SCAN_DURATION_MS);
        }
      } else if (phaseRef.current === 'scanning') {
        const left = Math.max(0, SCAN_DURATION_MS - elapsed);
        setRemainingMs(left);
        if (left <= 0) {
          completedRef.current = true;
          updatePhase('done');
          onComplete();
          return;
        }
      } else {
        return;
      }

      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [onComplete, phase]);

  const handleStart = async () => {
    sensorDetectedRef.current = false;
    prevAccRef.current = null;
    consecutiveSpikesRef.current = 0;

    const MotionCtor = (
      typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null
    ) as DeviceMotionPermissionConstructor | null;

    if (MotionCtor && typeof MotionCtor.requestPermission === 'function') {
      try {
        const res = await MotionCtor.requestPermission();
        if (res !== 'granted') {
          updatePhase('manual');
          return;
        }
      } catch {
        updatePhase('manual');
        return;
      }
    } else if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      updatePhase('manual');
      return;
    }

    setRemainingMs(PREP_DURATION_MS);
    updatePhase('prep');
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-lg select-none">
      <div className="w-full bg-surface border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-sm text-center">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          POSA ASSEGNATA
        </span>
        <p className="font-headline text-headline-md text-on-surface">
          {currentPose}
        </p>

        {context?.isTestMode && phase === 'idle' && (
          <div className="pt-gutter-xs">
            <Button
              variant="secondary"
              size="compact"
              onClick={() => setPoseOffset((prev) => prev + 1)}
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>CAMBIA POSA</span>
            </Button>
          </div>
        )}
      </div>

      {phase === 'idle' && (
        <Button variant="primary" onClick={() => void handleStart()}>
          AVVIA SCANSIONE (7s)
        </Button>
      )}

      {(phase === 'prep' || phase === 'scanning') && (
        <div
          className={`w-full bg-surface border-2 rounded-md p-gutter-xl flex flex-col items-center gap-gutter-sm text-center ${
            phase === 'scanning' ? 'border-outline-focus' : 'border-outline'
          }`}
        >
          <span className="font-display text-display-lg tabular-nums text-on-background">
            {(remainingMs / 1000).toFixed(1)}s
          </span>
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            {phase === 'prep' ? 'METTITI IN POSA' : 'SCANSIONE • RESTA IMMOBILE'}
          </span>
        </div>
      )}

      {phase === 'failed' && (
        <div className="flex flex-col gap-gutter-md">
          <div className="w-full bg-surface border border-primary rounded-md p-gutter-md text-center">
            <span className="font-code text-label-sm uppercase text-primary">
              MOVIMENTO RILEVATO • RIPROVA
            </span>
          </div>
          <Button variant="primary" onClick={() => void handleStart()}>
            RIPROVA SCANSIONE
          </Button>
        </div>
      )}

      {phase === 'manual' && (
        <SilentHoldFallback
          durationMs={SCAN_DURATION_MS}
          label="TIENI PREMUTO E RESTA IMMOBILE"
          holdingLabel="SCANSIONE MANUALE"
          doneLabel="STATUA CONFERMATA"
          instruction="SENSORE ASSENTE • TIENI PREMUTO 7s IN POSA"
          onComplete={onComplete}
        />
      )}

      {phase === 'done' && (
        <div className="w-full bg-surface border-2 border-success rounded-md p-gutter-xl flex flex-col items-center gap-gutter-sm text-center">
          <span className="font-display text-display-lg tabular-nums text-success">
            0.0s
          </span>
          <span className="font-code text-label-sm uppercase text-success">
            SCANSIONE COMPLETATA
          </span>
        </div>
      )}
    </div>
  );
}

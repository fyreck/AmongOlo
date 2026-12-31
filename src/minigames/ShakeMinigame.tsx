import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

interface DeviceMotionPermissionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const SEGMENTS = 10;
const SHAKE_DELTA_THRESHOLD = 14;
const SHAKE_DEBOUNCE_MS = 140;
const SHAKE_GAIN = 9;
const TAP_GAIN = 7;
const DECAY_PER_SEC = 3.5;

export function ShakeMinigame({ onComplete }: MinigameProps) {
  const [started, setStarted] = useState(false);
  const [sensorEnabled, setSensorEnabled] = useState(false);
  const [charge, setCharge] = useState(0);

  const chargeRef = useRef(0);
  const completedRef = useRef(false);
  const lastSampleRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const lastPeakAtRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const addCharge = (amount: number) => {
    if (completedRef.current) {
      return;
    }
    const next = Math.min(100, chargeRef.current + amount);
    chargeRef.current = next;
    setCharge(next);

    if (next >= 100) {
      completedRef.current = true;
      onComplete();
      return;
    }

    haptics.shakeTick();
  };

  useEffect(() => {
    if (!started || !sensorEnabled) {
      return;
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      if (completedRef.current) {
        return;
      }
      const acc = event.accelerationIncludingGravity ?? event.acceleration;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) {
        return;
      }

      const prev = lastSampleRef.current;
      lastSampleRef.current = { x: acc.x, y: acc.y, z: acc.z };
      if (!prev) {
        return;
      }

      const delta =
        Math.abs(acc.x - prev.x) +
        Math.abs(acc.y - prev.y) +
        Math.abs(acc.z - prev.z);
      const now = performance.now();

      if (delta > SHAKE_DELTA_THRESHOLD && now - lastPeakAtRef.current >= SHAKE_DEBOUNCE_MS) {
        lastPeakAtRef.current = now;
        addCharge(SHAKE_GAIN);
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [sensorEnabled, started]);

  useEffect(() => {
    if (!started) {
      return;
    }

    lastFrameRef.current = null;
    const loop = (now: number) => {
      if (completedRef.current) {
        return;
      }
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dtSec = Math.min(0.05, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      if (chargeRef.current > 0 && chargeRef.current < 100) {
        const next = Math.max(0, chargeRef.current - DECAY_PER_SEC * dtSec);
        chargeRef.current = next;
        setCharge(next);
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
  }, [started]);

  const handleStart = async () => {
    chargeRef.current = 0;
    lastSampleRef.current = null;
    setCharge(0);

    const MotionCtor = (
      typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null
    ) as DeviceMotionPermissionConstructor | null;

    if (MotionCtor && typeof MotionCtor.requestPermission === 'function') {
      try {
        const permission = await MotionCtor.requestPermission();
        setSensorEnabled(permission === 'granted');
      } catch {
        setSensorEnabled(false);
      }
    } else if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
      setSensorEnabled(true);
    } else {
      setSensorEnabled(false);
    }

    setStarted(true);
  };

  const roundedPct = Math.round(charge);
  const filledSegments = Math.floor((charge / 100) * SEGMENTS);

  if (!started) {
    return (
      <div className="w-full max-w-md mx-auto flex flex-col items-center gap-gutter-xl select-none">
        <div className="w-full bg-surface border border-outline rounded-md p-gutter-lg flex flex-col items-center text-center gap-gutter-sm">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            RICARICA DINAMO
          </span>
          <p className="font-body text-body-md text-on-surface">
            Agita il telefono per portare la carica al 100% (o usa il pulsante manuale)
          </p>
        </div>

        <Button variant="primary" onClick={() => void handleStart()}>
          AVVIA DINAMO
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-xl select-none">
      <div className="flex flex-col items-center gap-gutter-xs">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          CARICA ATTUALE
        </span>
        <span
          className={`font-display text-display-lg-mobile tabular-nums ${
            roundedPct >= 100 ? 'text-success' : 'text-on-background'
          }`}
        >
          {roundedPct}%
        </span>
      </div>

      <div
        className="grid grid-cols-10 gap-1.5 bg-surface border border-outline rounded-md p-gutter-md"
        aria-label={`Carica ${roundedPct} percento`}
      >
        {Array.from({ length: SEGMENTS }, (_, idx) => {
          const isActive = idx < filledSegments || roundedPct >= 100;
          return (
            <div
              key={idx}
              className={`h-14 rounded-sm border transition-colors duration-state-change ease-state-change ${
                roundedPct >= 100
                  ? 'bg-success border-success'
                  : isActive
                    ? 'bg-primary border-primary'
                    : 'bg-surface-container border-outline'
              }`}
            />
          );
        })}
      </div>

      <button
        type="button"
        onPointerDown={(event) => {
          event.preventDefault();
          addCharge(TAP_GAIN);
        }}
        className="min-h-[72px] w-full bg-surface hover:bg-surface-container active:bg-surface-container border border-outline rounded font-label text-label-lg uppercase text-on-surface touch-none flex flex-col items-center justify-center gap-gutter-xs transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
      >
        <span>CARICA MANUALE (TAP)</span>
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          {sensorEnabled ? 'AGITA O TOCCA RAPIDAMENTE' : 'TOCCA RAPIDAMENTE'}
        </span>
      </button>
    </div>
  );
}

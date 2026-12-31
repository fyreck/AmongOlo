import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

interface DeviceOrientationPermissionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const TARGET_HOLD_MS = 4000;
const DECAY_RATE = 0.6;
const ARENA_SIZE = 220;
const ARENA_CENTER = ARENA_SIZE / 2;
const OUTER_RING_RADIUS = 100;
const OUTER_CIRCUMFERENCE = 2 * Math.PI * OUTER_RING_RADIUS;
const MAX_DOT_RADIUS = 74;
const SAFE_DOT_RADIUS = 29; // approx ±7° out of ±18°
const MAX_TILT_DEG = 18;
const SENSOR_DETECT_TIMEOUT_MS = 800;

type BalancePhase = 'idle' | 'sensor' | 'touch' | 'done';

export function BalanceMinigame({ onComplete }: MinigameProps) {
  const [phase, setPhase] = useState<BalancePhase>('idle');
  const [progress, setProgress] = useState(0);
  const [dot, setDot] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isInside, setIsInside] = useState(true);

  const phaseRef = useRef<BalancePhase>('idle');
  const completedRef = useRef(false);
  const progressMsRef = useRef(0);
  const dotRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const baselineRef = useRef<{ beta: number; gamma: number } | null>(null);
  const latestTiltRef = useRef<{ beta: number; gamma: number } | null>(null);
  const sensorActiveRef = useRef(false);
  const draggingRef = useRef(false);
  const lastFrameRef = useRef<number | null>(null);
  const driftPhaseRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const detectTimerRef = useRef<number | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const lastHapticSecRef = useRef(0);

  const updatePhase = (next: BalancePhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (detectTimerRef.current !== null) {
        window.clearTimeout(detectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== 'sensor') {
      return;
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null) {
        return;
      }
      sensorActiveRef.current = true;
      latestTiltRef.current = { beta: event.beta, gamma: event.gamma };
      if (!baselineRef.current) {
        baselineRef.current = { beta: event.beta, gamma: event.gamma };
      }
    };

    window.addEventListener('deviceorientation', handleOrientation);
    detectTimerRef.current = window.setTimeout(() => {
      if (!sensorActiveRef.current && phaseRef.current === 'sensor') {
        updatePhase('touch');
      }
    }, SENSOR_DETECT_TIMEOUT_MS);

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      if (detectTimerRef.current !== null) {
        window.clearTimeout(detectTimerRef.current);
        detectTimerRef.current = null;
      }
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'sensor' && phase !== 'touch') {
      return;
    }

    lastFrameRef.current = null;

    const tick = (now: number) => {
      if (completedRef.current) {
        return;
      }
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dtSec = Math.min(0.05, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      let nextX = dotRef.current.x;
      let nextY = dotRef.current.y;

      if (phaseRef.current === 'sensor' && latestTiltRef.current && baselineRef.current) {
        const dGamma = latestTiltRef.current.gamma - baselineRef.current.gamma;
        const dBeta = latestTiltRef.current.beta - baselineRef.current.beta;
        const normX = Math.max(-1, Math.min(1, dGamma / MAX_TILT_DEG));
        const normY = Math.max(-1, Math.min(1, dBeta / MAX_TILT_DEG));
        nextX = normX * MAX_DOT_RADIUS;
        nextY = normY * MAX_DOT_RADIUS;
      } else if (phaseRef.current === 'touch' && !draggingRef.current) {
        driftPhaseRef.current += dtSec * 1.4;
        const angle = driftPhaseRef.current;
        const pushSpeed = 38 * dtSec;
        nextX += Math.cos(angle * 1.3) * pushSpeed + (nextX === 0 ? 12 * dtSec : Math.sign(nextX) * 14 * dtSec);
        nextY += Math.sin(angle * 1.7) * pushSpeed + (nextY === 0 ? 8 * dtSec : Math.sign(nextY) * 14 * dtSec);
      }

      const dist = Math.hypot(nextX, nextY);
      if (dist > MAX_DOT_RADIUS) {
        const scale = MAX_DOT_RADIUS / dist;
        nextX *= scale;
        nextY *= scale;
      }

      dotRef.current = { x: nextX, y: nextY };
      setDot({ x: nextX, y: nextY });

      const inside = Math.hypot(nextX, nextY) <= SAFE_DOT_RADIUS;
      setIsInside(inside);

      if (inside) {
        progressMsRef.current = Math.min(
          TARGET_HOLD_MS,
          progressMsRef.current + dtSec * 1000,
        );
        const secStep = Math.floor(progressMsRef.current / 1000);
        if (secStep > lastHapticSecRef.current && secStep < 4) {
          lastHapticSecRef.current = secStep;
          haptics.minigameSequenceStep();
        }
      } else {
        progressMsRef.current = Math.max(
          0,
          progressMsRef.current - dtSec * 1000 * DECAY_RATE,
        );
        lastHapticSecRef.current = Math.floor(progressMsRef.current / 1000);
      }

      setProgress(progressMsRef.current / TARGET_HOLD_MS);

      if (progressMsRef.current >= TARGET_HOLD_MS) {
        completedRef.current = true;
        updatePhase('done');
        onComplete();
        return;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [onComplete, phase]);

  const handleStart = async () => {
    progressMsRef.current = 0;
    lastHapticSecRef.current = 0;
    sensorActiveRef.current = false;
    baselineRef.current = null;
    latestTiltRef.current = null;
    dotRef.current = { x: 0, y: 0 };
    setDot({ x: 0, y: 0 });
    setProgress(0);

    const OrientationCtor = (
      typeof DeviceOrientationEvent !== 'undefined'
        ? DeviceOrientationEvent
        : null
    ) as DeviceOrientationPermissionConstructor | null;

    if (OrientationCtor && typeof OrientationCtor.requestPermission === 'function') {
      try {
        const res = await OrientationCtor.requestPermission();
        if (res === 'granted') {
          updatePhase('sensor');
        } else {
          updatePhase('touch');
        }
        return;
      } catch {
        updatePhase('touch');
        return;
      }
    }

    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      updatePhase('sensor');
      return;
    }

    updatePhase('touch');
  };

  const handleRecalibrate = () => {
    if (latestTiltRef.current) {
      baselineRef.current = { ...latestTiltRef.current };
      haptics.tap();
    }
  };

  const updateTouchDot = (clientX: number, clientY: number) => {
    const arena = arenaRef.current;
    if (!arena) {
      return;
    }
    const rect = arena.getBoundingClientRect();
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_DOT_RADIUS) {
      const scale = MAX_DOT_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }
    dotRef.current = { x: dx, y: dy };
    setDot({ x: dx, y: dy });
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== 'touch') {
      return;
    }
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Safe fallback
    }
    draggingRef.current = true;
    updateTouchDot(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== 'touch' || !draggingRef.current) {
      return;
    }
    updateTouchDot(event.clientX, event.clientY);
  };

  const handlePointerEnd = () => {
    draggingRef.current = false;
  };

  const remainingSec = Math.max(0, (TARGET_HOLD_MS * (1 - progress)) / 1000).toFixed(1);
  const strokeDashoffset = OUTER_CIRCUMFERENCE * (1 - progress);

  if (phase === 'idle') {
    return (
      <div className="w-full max-w-md mx-auto flex flex-col items-center gap-gutter-xl select-none">
        <div className="w-full bg-surface border border-outline rounded-md p-gutter-lg flex flex-col items-center text-center gap-gutter-sm">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            TEST STABILITÀ
          </span>
          <p className="font-body text-body-md text-on-surface">
            Mantieni il puntino dentro il cerchio verde per 4 secondi continui
          </p>
        </div>

        <Button variant="primary" onClick={() => void handleStart()}>
          AVVIA TEST
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-gutter-lg select-none">
      <div className="w-full flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          {phase === 'touch' ? 'MODALITÀ TOUCH' : 'MODALITÀ SENSORE'}
        </span>
        <span className="font-code text-headline-md text-on-surface tabular-nums">
          {remainingSec}s
        </span>
      </div>

      <div
        ref={arenaRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        className="relative w-[220px] h-[220px] flex items-center justify-center touch-none"
      >
        <svg
          viewBox={`0 0 ${ARENA_SIZE} ${ARENA_SIZE}`}
          className="w-[220px] h-[220px] pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx={ARENA_CENTER}
            cy={ARENA_CENTER}
            r={OUTER_RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            className="text-outline"
          />
          <circle
            cx={ARENA_CENTER}
            cy={ARENA_CENTER}
            r={OUTER_RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={OUTER_CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
            transform={`rotate(-90 ${ARENA_CENTER} ${ARENA_CENTER})`}
            className={phase === 'done' || isInside ? 'text-success' : 'text-primary'}
          />
          <circle
            cx={ARENA_CENTER}
            cy={ARENA_CENTER}
            r={SAFE_DOT_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className={isInside ? 'text-success' : 'text-outline'}
          />
          <circle
            cx={ARENA_CENTER + dot.x}
            cy={ARENA_CENTER + dot.y}
            r="12"
            className={isInside ? 'fill-success' : 'fill-primary'}
          />
        </svg>
      </div>

      <span
        className={`font-code text-label-sm uppercase text-center ${
          phase === 'done'
            ? 'text-success'
            : isInside
              ? 'text-success'
              : 'text-primary'
        }`}
      >
        {phase === 'done'
          ? 'STABILITÀ CONFERMATA'
          : phase === 'touch'
            ? 'TRASCINA E TIENI IL PUNTINO AL CENTRO'
            : isInside
              ? 'RESTA FERMO NEL CERCHIO'
              : 'RIENTRA NEL CERCHIO VERDE'}
      </span>

      {phase === 'sensor' && (
        <div className="w-full grid grid-cols-2 gap-gutter-sm">
          <Button variant="secondary" size="compact" onClick={handleRecalibrate}>
            RICALIBRA
          </Button>
          <Button
            variant="secondary"
            size="compact"
            onClick={() => updatePhase('touch')}
          >
            MODALITÀ TOUCH
          </Button>
        </div>
      )}
    </div>
  );
}

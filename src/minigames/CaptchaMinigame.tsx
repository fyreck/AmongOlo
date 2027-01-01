import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  Anchor,
  ArrowUp,
  Eye,
  Flame,
  Home,
  KeyRound,
  Lock,
  Radio,
  RefreshCw,
  Rocket,
  RotateCcw,
  RotateCw,
  Shield,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { NumericCodePad } from '@/components/minigames/NumericCodePad';
import { Button } from '@/components/ui/Button';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

type CaptchaStyle = 'GRID' | 'CODE' | 'ROTATE' | 'SLIDER';

const CAPTCHA_STYLES: readonly CaptchaStyle[] = [
  'GRID',
  'CODE',
  'ROTATE',
  'SLIDER',
];

const STYLE_LABELS: Record<CaptchaStyle, string> = {
  GRID: 'GRIGLIA SIMBOLI',
  CODE: 'CODICE DISTORTO',
  ROTATE: 'ALLINEA SIMBOLO',
  SLIDER: 'INCASTRA BLOCCO',
};

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function randomInt(maxExclusive: number): number {
  return Math.floor(Math.random() * maxExclusive);
}

// ------------------------------------------------------------
// GRID style
// ------------------------------------------------------------
interface GridSymbolSpec {
  id: string;
  label: string;
  icon: LucideIcon;
}

const GRID_SYMBOLS: readonly GridSymbolSpec[] = [
  { id: 'SHIELD', label: 'SCUDO', icon: Shield },
  { id: 'LOCK', label: 'LUCCHETTO', icon: Lock },
  { id: 'KEY', label: 'CHIAVE', icon: KeyRound },
  { id: 'FLAME', label: 'FIAMMA', icon: Flame },
  { id: 'ZAP', label: 'FULMINE', icon: Zap },
  { id: 'WIFI', label: 'WI-FI', icon: Wifi },
  { id: 'EYE', label: 'OCCHIO', icon: Eye },
  { id: 'RADIO', label: 'RADIO', icon: Radio },
];

interface GridChallenge {
  target: GridSymbolSpec;
  cells: GridSymbolSpec[];
  targetIndices: number[];
}

function generateGridChallenge(): GridChallenge {
  const target = GRID_SYMBOLS[randomInt(GRID_SYMBOLS.length)];
  const distractors = GRID_SYMBOLS.filter((s) => s.id !== target.id);
  const targetCount = 3 + randomInt(2); // 3 or 4

  const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  const targetIndices = indices.slice(0, targetCount).sort((a, b) => a - b);
  const targetSet = new Set(targetIndices);
  const cells: GridSymbolSpec[] = [];

  for (let i = 0; i < 9; i += 1) {
    if (targetSet.has(i)) {
      cells.push(target);
    } else {
      cells.push(distractors[randomInt(distractors.length)]);
    }
  }

  return { target, cells, targetIndices };
}

// ------------------------------------------------------------
// CODE style
// ------------------------------------------------------------
interface CodeGlyph {
  digit: string;
  x: number;
  y: number;
  rotate: number;
}

interface NoiseLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface NoiseDot {
  cx: number;
  cy: number;
  r: number;
}

interface CodeChallenge {
  code: string;
  glyphs: CodeGlyph[];
  lines: NoiseLine[];
  dots: NoiseDot[];
}

function generateCodeChallenge(): CodeChallenge {
  const digits = Array.from({ length: 4 }, () => String(randomInt(10)));
  const code = digits.join('');
  const glyphs: CodeGlyph[] = digits.map((digit, idx) => ({
    digit,
    x: 44 + idx * 58 + (randomInt(9) - 4),
    y: 56 + (randomInt(13) - 6),
    rotate: randomInt(37) - 18,
  }));

  const lines: NoiseLine[] = Array.from({ length: 6 }, () => ({
    x1: randomInt(40),
    y1: 10 + randomInt(68),
    x2: 220 + randomInt(40),
    y2: 10 + randomInt(68),
  }));

  const dots: NoiseDot[] = Array.from({ length: 18 }, () => ({
    cx: 12 + randomInt(236),
    cy: 8 + randomInt(72),
    r: 1 + randomInt(2),
  }));

  return { code, glyphs, lines, dots };
}

// ------------------------------------------------------------
// ROTATE style
// ------------------------------------------------------------
const ROTATE_ICONS: readonly { label: string; icon: LucideIcon }[] = [
  { label: 'FRECCIA', icon: ArrowUp },
  { label: 'SCUDO', icon: Shield },
  { label: 'CASA', icon: Home },
  { label: 'LUCCHETTO', icon: Lock },
  { label: 'RAZZO', icon: Rocket },
  { label: 'ANCORA', icon: Anchor },
];

interface RotateChallenge {
  label: string;
  icon: LucideIcon;
  angle: number;
}

function generateRotateChallenge(excludeLabel?: string): RotateChallenge {
  const pool = excludeLabel
    ? ROTATE_ICONS.filter((item) => item.label !== excludeLabel)
    : ROTATE_ICONS;
  const spec = pool[randomInt(pool.length)];
  const startAngles = [90, 180, 270] as const;
  return {
    label: spec.label,
    icon: spec.icon,
    angle: startAngles[randomInt(startAngles.length)],
  };
}

// ------------------------------------------------------------
// SLIDER style
// ------------------------------------------------------------
const SLIDER_TOLERANCE = 6;

function generateSliderTarget(): number {
  return 25 + randomInt(56); // 25..80%
}

export function CaptchaMinigame({ onComplete, context }: MinigameProps) {
  const [styleOffset, setStyleOffset] = useState(0);
  const completedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const baseHash = fnv1a32(
    `${context?.playerId ?? context?.taskId ?? 'captcha'}:captcha`,
  );
  const activeStyle =
    CAPTCHA_STYLES[
      (baseHash + (context?.variantIndex ?? 0) + styleOffset) %
        CAPTCHA_STYLES.length
    ];

  // GRID state
  const [gridChallenge, setGridChallenge] = useState<GridChallenge>(
    generateGridChallenge,
  );
  const [selectedCells, setSelectedCells] = useState<number[]>([]);
  const [gridStatus, setGridStatus] = useState<'neutral' | 'error' | 'success'>(
    'neutral',
  );
  const [gridText, setGridText] = useState<string | null>(null);

  // CODE state
  const [codeChallenge, setCodeChallenge] = useState<CodeChallenge>(
    generateCodeChallenge,
  );
  const [codeInput, setCodeInput] = useState('');
  const [codeStatus, setCodeStatus] = useState<'neutral' | 'error' | 'success'>(
    'neutral',
  );
  const [codeText, setCodeText] = useState<string | null>(null);

  // ROTATE state
  const [rotateRound, setRotateRound] = useState(0);
  const [rotateChallenge, setRotateChallenge] = useState<RotateChallenge>(() =>
    generateRotateChallenge(),
  );
  const [rotateStatus, setRotateStatus] = useState<
    'neutral' | 'error' | 'success'
  >('neutral');
  const [rotateText, setRotateText] = useState<string | null>(null);

  // SLIDER state
  const [sliderRound, setSliderRound] = useState(0);
  const [sliderTarget, setSliderTarget] = useState<number>(generateSliderTarget);
  const [sliderPos, setSliderPos] = useState(0);
  const [sliderStatus, setSliderStatus] = useState<
    'neutral' | 'error' | 'success'
  >('neutral');
  const [sliderText, setSliderText] = useState<string | null>(null);
  const sliderTrackRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPendingTimer();
  }, [clearPendingTimer]);

  const finishCaptcha = useCallback(() => {
    if (completedRef.current) {
      return;
    }
    completedRef.current = true;
    clearPendingTimer();
    onComplete();
  }, [clearPendingTimer, onComplete]);

  const handleCycleStyle = () => {
    if (completedRef.current) {
      return;
    }
    clearPendingTimer();
    haptics.tap();
    setStyleOffset((prev) => prev + 1);
    setGridChallenge(generateGridChallenge());
    setSelectedCells([]);
    setGridStatus('neutral');
    setGridText(null);
    setCodeChallenge(generateCodeChallenge());
    setCodeInput('');
    setCodeStatus('neutral');
    setCodeText(null);
    setRotateRound(0);
    setRotateChallenge(generateRotateChallenge());
    setRotateStatus('neutral');
    setRotateText(null);
    setSliderRound(0);
    setSliderTarget(generateSliderTarget());
    setSliderPos(0);
    setSliderStatus('neutral');
    setSliderText(null);
  };

  // GRID handlers
  const handleToggleCell = (index: number) => {
    if (completedRef.current || gridStatus === 'error') {
      return;
    }
    haptics.tap();
    setGridStatus('neutral');
    setGridText(null);
    setSelectedCells((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  };

  const handleVerifyGrid = () => {
    if (completedRef.current || gridStatus === 'error') {
      return;
    }
    const sortedPicked = [...selectedCells].sort((a, b) => a - b);
    const isExactMatch =
      sortedPicked.length === gridChallenge.targetIndices.length &&
      sortedPicked.every((val, idx) => val === gridChallenge.targetIndices[idx]);

    if (isExactMatch) {
      setGridStatus('success');
      setGridText('VERIFICA SUPERATA');
      finishCaptcha();
      return;
    }

    haptics.minigameError();
    setGridStatus('error');
    setGridText('SELEZIONE ERRATA • NUOVA GRIGLIA');
    clearPendingTimer();
    timerRef.current = window.setTimeout(() => {
      if (!completedRef.current) {
        setGridChallenge(generateGridChallenge());
        setSelectedCells([]);
        setGridStatus('neutral');
        setGridText(null);
      }
    }, 450);
  };

  // CODE handler
  const handleCodeSubmit = (entered: string) => {
    if (completedRef.current || codeStatus === 'error') {
      return;
    }
    if (entered === codeChallenge.code) {
      setCodeStatus('success');
      setCodeText('CODICE VERIFICATO');
      finishCaptcha();
      return;
    }

    haptics.minigameError();
    setCodeStatus('error');
    setCodeText('CODICE ERRATO • NUOVO CODICE');
    clearPendingTimer();
    timerRef.current = window.setTimeout(() => {
      if (!completedRef.current) {
        setCodeChallenge(generateCodeChallenge());
        setCodeInput('');
        setCodeStatus('neutral');
        setCodeText(null);
      }
    }, 400);
  };

  // ROTATE handlers
  const handleRotate = (deltaDeg: number) => {
    if (completedRef.current || rotateStatus === 'success') {
      return;
    }
    haptics.tap();
    setRotateStatus('neutral');
    setRotateText(null);
    setRotateChallenge((prev) => ({
      ...prev,
      angle: (prev.angle + deltaDeg + 360) % 360,
    }));
  };

  const handleVerifyRotate = () => {
    if (completedRef.current || rotateStatus === 'success') {
      return;
    }
    if (rotateChallenge.angle % 360 === 0) {
      if (rotateRound >= 1) {
        setRotateStatus('success');
        setRotateText('ALLINEAMENTO CONFERMATO');
        finishCaptcha();
        return;
      }
      haptics.minigameStep();
      setRotateStatus('success');
      setRotateText('CORRETTO • PROSSIMO SIMBOLO');
      clearPendingTimer();
      timerRef.current = window.setTimeout(() => {
        if (!completedRef.current) {
          setRotateRound(1);
          setRotateChallenge((prev) => generateRotateChallenge(prev.label));
          setRotateStatus('neutral');
          setRotateText(null);
        }
      }, 350);
      return;
    }

    haptics.minigameError();
    setRotateStatus('error');
    setRotateText('NON È DRITTO • RUOTA ANCORA');
  };

  // SLIDER handlers
  const updateSliderFromClientX = (clientX: number) => {
    const track = sliderTrackRef.current;
    if (!track) {
      return 0;
    }
    const rect = track.getBoundingClientRect();
    const usableWidth = Math.max(1, rect.width - 48);
    const relative = Math.max(0, Math.min(usableWidth, clientX - rect.left - 24));
    const pct = Math.round((relative / usableWidth) * 100);
    setSliderPos(pct);
    return pct;
  };

  const handleSliderDown = (event: PointerEvent<HTMLDivElement>) => {
    if (completedRef.current || sliderStatus === 'success') {
      return;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Safe fallback
    }
    isDraggingRef.current = true;
    setSliderStatus('neutral');
    setSliderText(null);
    updateSliderFromClientX(event.clientX);
  };

  const handleSliderMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || completedRef.current) {
      return;
    }
    updateSliderFromClientX(event.clientX);
  };

  const handleSliderUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || completedRef.current) {
      return;
    }
    isDraggingRef.current = false;
    const finalPct = updateSliderFromClientX(event.clientX);
    if (Math.abs(finalPct - sliderTarget) <= SLIDER_TOLERANCE) {
      if (sliderRound >= 1) {
        setSliderStatus('success');
        setSliderText('INCASTRO VERIFICATO');
        finishCaptcha();
        return;
      }
      haptics.minigameStep();
      setSliderStatus('success');
      setSliderText('CENTRATO • PROSSIMO BLOCCO');
      clearPendingTimer();
      timerRef.current = window.setTimeout(() => {
        if (!completedRef.current) {
          setSliderRound(1);
          setSliderTarget(generateSliderTarget());
          setSliderPos(0);
          setSliderStatus('neutral');
          setSliderText(null);
        }
      }, 350);
      return;
    }

    haptics.minigameError();
    setSliderStatus('error');
    setSliderText('FUORI BERSAGLIO • RIPROVA');
    clearPendingTimer();
    timerRef.current = window.setTimeout(() => {
      if (!completedRef.current) {
        setSliderPos(0);
        setSliderStatus('neutral');
        setSliderText(null);
      }
    }, 350);
  };

  const TargetGridIcon = gridChallenge.target.icon;
  const RotateIcon = rotateChallenge.icon;

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md select-none">
      <div className="bg-surface border border-outline rounded-md p-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <span className="font-code text-label-sm uppercase text-on-surface-variant">
            VERIFICA UMANA • NON SONO UN BOT
          </span>
          <span className="font-code text-label-sm uppercase text-on-background">
            {STYLE_LABELS[activeStyle]}
          </span>
        </div>

        {context?.isTestMode && (
          <Button
            variant="secondary"
            size="compact"
            onClick={handleCycleStyle}
            className="w-auto shrink-0"
          >
            <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>CAMBIA STILE</span>
          </Button>
        )}
      </div>

      {activeStyle === 'GRID' && (
        <div className="flex flex-col gap-gutter-md">
          <div className="bg-surface border border-outline rounded px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
            <span className="font-code text-label-sm uppercase text-on-surface">
              SELEZIONA TUTTI: {gridChallenge.target.label}
            </span>
            <TargetGridIcon
              className="w-6 h-6 text-success shrink-0"
              aria-hidden="true"
            />
          </div>

          <div className="grid grid-cols-3 gap-gutter-sm">
            {gridChallenge.cells.map((cell, idx) => {
              const Icon = cell.icon;
              const isSelected = selectedCells.includes(idx);
              return (
                <button
                  key={`${idx}-${cell.id}`}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`Cella ${idx + 1}: ${cell.label}`}
                  onClick={() => handleToggleCell(idx)}
                  className={`aspect-square min-h-[84px] rounded-md border-2 flex items-center justify-center transition-colors duration-state-change ease-state-change touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                    gridStatus === 'success' && isSelected
                      ? 'bg-success/20 border-success text-success'
                      : gridStatus === 'error' && isSelected
                        ? 'bg-primary/20 border-primary text-primary'
                        : isSelected
                          ? 'bg-surface-container border-outline-focus text-on-background'
                          : 'bg-surface hover:bg-surface-container border-outline text-on-surface-variant'
                  }`}
                >
                  <Icon className="w-9 h-9" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="min-h-[20px] text-center">
            {gridText && (
              <span
                className={`font-code text-label-sm uppercase ${
                  gridStatus === 'error'
                    ? 'text-primary'
                    : gridStatus === 'success'
                      ? 'text-success'
                      : 'text-on-surface-variant'
                }`}
              >
                {gridText}
              </span>
            )}
          </div>

          <Button
            variant="primary"
            disabled={selectedCells.length === 0 || gridStatus === 'error'}
            onClick={handleVerifyGrid}
          >
            VERIFICA
          </Button>
        </div>
      )}

      {activeStyle === 'CODE' && (
        <div className="flex flex-col gap-gutter-md">
          <div className="w-full bg-surface border border-outline rounded-md p-gutter-sm flex flex-col items-center gap-gutter-xs">
            <svg
              viewBox="0 0 260 88"
              className="w-full max-w-[260px] h-[88px] bg-background border border-outline rounded"
              role="img"
              aria-label="Codice CAPTCHA da trascrivere"
            >
              {codeChallenge.lines.map((line, i) => (
                <line
                  key={`l-${i}`}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke="#242424"
                  strokeWidth="2"
                />
              ))}
              {codeChallenge.dots.map((dot, i) => (
                <circle
                  key={`d-${i}`}
                  cx={dot.cx}
                  cy={dot.cy}
                  r={dot.r}
                  fill="#242424"
                />
              ))}
              {codeChallenge.glyphs.map((glyph, i) => (
                <text
                  key={`g-${i}`}
                  x={glyph.x}
                  y={glyph.y}
                  fill="#B3B3B3"
                  fontFamily="Spline Sans Mono, monospace"
                  fontSize="40"
                  fontWeight="700"
                  textAnchor="middle"
                  transform={`rotate(${glyph.rotate} ${glyph.x} ${glyph.y})`}
                >
                  {glyph.digit}
                </text>
              ))}
            </svg>
            <span className="font-code text-label-sm uppercase text-on-surface-variant">
              DIGITA LE 4 CIFRE
            </span>
          </div>

          <NumericCodePad
            value={codeInput}
            length={4}
            disabled={completedRef.current || codeStatus === 'error'}
            statusText={codeText}
            statusVariant={codeStatus}
            onChange={(next) => {
              if (codeStatus === 'error' && next.length < 4) {
                setCodeStatus('neutral');
                setCodeText(null);
              }
              setCodeInput(next);
            }}
            onSubmit={handleCodeSubmit}
          />
        </div>
      )}

      {activeStyle === 'ROTATE' && (
        <div className="flex flex-col items-center gap-gutter-lg">
          <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
            SIMBOLO {rotateRound + 1} / 2 • METTILO DRITTO
          </span>

          <div
            className={`relative w-44 h-44 rounded-full bg-surface border-2 flex items-center justify-center ${
              rotateStatus === 'success'
                ? 'border-success'
                : rotateStatus === 'error'
                  ? 'border-primary'
                  : 'border-outline'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-1 h-4 rounded-full absolute top-1.5 left-1/2 -translate-x-1/2 ${
                rotateStatus === 'success' ? 'bg-success' : 'bg-on-surface-variant'
              }`}
            />
            <div
              style={{ transform: `rotate(${rotateChallenge.angle}deg)` }}
              className={
                rotateStatus === 'success'
                  ? 'text-success'
                  : rotateStatus === 'error'
                    ? 'text-primary'
                    : 'text-on-background'
              }
            >
              <RotateIcon className="w-20 h-20" aria-hidden="true" />
            </div>
          </div>

          <div className="w-full grid grid-cols-2 gap-gutter-sm">
            <Button variant="secondary" onClick={() => handleRotate(-90)}>
              <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>RUOTA -90°</span>
            </Button>
            <Button variant="secondary" onClick={() => handleRotate(90)}>
              <RotateCw className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>RUOTA +90°</span>
            </Button>
          </div>

          <div className="min-h-[20px] text-center">
            {rotateText && (
              <span
                className={`font-code text-label-sm uppercase ${
                  rotateStatus === 'error'
                    ? 'text-primary'
                    : rotateStatus === 'success'
                      ? 'text-success'
                      : 'text-on-surface-variant'
                }`}
              >
                {rotateText}
              </span>
            )}
          </div>

          <Button variant="primary" onClick={handleVerifyRotate}>
            VERIFICA
          </Button>
        </div>
      )}

      {activeStyle === 'SLIDER' && (
        <div className="flex flex-col gap-gutter-lg">
          <span className="font-code text-label-sm uppercase text-on-surface-variant text-center tabular-nums">
            ALLINEAMENTO {sliderRound + 1} / 2 • TRASCINA NEL RIQUADRO VERDE
          </span>

          <div className="relative h-24 w-full bg-surface border border-outline rounded-md overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute top-1/2 -translate-y-1/2 h-14 w-14 rounded border-2 border-dashed border-success bg-background"
              style={{ left: `calc(${sliderTarget}% * 0.8 + 4px)` }}
            />
            <div
              aria-hidden="true"
              className={`absolute top-1/2 -translate-y-1/2 h-14 w-14 rounded border-2 ${
                sliderStatus === 'success'
                  ? 'bg-success border-success'
                  : sliderStatus === 'error'
                    ? 'bg-primary border-primary'
                    : 'bg-surface-container border-outline-focus'
              }`}
              style={{ left: `calc(${sliderPos}% * 0.8 + 4px)` }}
            />
          </div>

          <div
            ref={sliderTrackRef}
            onPointerDown={handleSliderDown}
            onPointerMove={handleSliderMove}
            onPointerUp={handleSliderUp}
            onPointerCancel={handleSliderUp}
            role="slider"
            aria-label="Cursore allineamento captcha"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={sliderPos}
            tabIndex={0}
            className="relative min-h-[56px] w-full bg-surface-container border border-outline rounded px-1 flex items-center touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <div
              className={`absolute top-1 bottom-1 w-12 rounded border flex items-center justify-center font-code text-label-sm uppercase ${
                sliderStatus === 'success'
                  ? 'bg-success border-success text-on-success'
                  : sliderStatus === 'error'
                    ? 'bg-primary border-primary text-on-primary'
                    : 'bg-surface border-outline-focus text-on-background'
              }`}
              style={{ left: `calc((100% - 48px) * ${sliderPos / 100})` }}
            >
              ↔
            </div>
          </div>

          <div className="min-h-[20px] text-center">
            {sliderText && (
              <span
                className={`font-code text-label-sm uppercase ${
                  sliderStatus === 'error'
                    ? 'text-primary'
                    : sliderStatus === 'success'
                      ? 'text-success'
                      : 'text-on-surface-variant'
                }`}
              >
                {sliderText}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useRef, useState } from 'react';
import { haptics } from '@/lib/haptics';
import type { MinigameProps } from '@/minigames/types';

const GRID_SIZE = 4;
const N = 1;
const E = 2;
const S = 4;
const W = 8;

const DECOY_MASKS = [5, 10, 3, 6, 12, 9, 7, 14, 13, 11] as const;

const DIRECTIONS: ReadonlyArray<{
  dr: number;
  dc: number;
  dir: number;
  opp: number;
}> = [
  { dr: -1, dc: 0, dir: N, opp: S },
  { dr: 0, dc: 1, dir: E, opp: W },
  { dr: 1, dc: 0, dir: S, opp: N },
  { dr: 0, dc: -1, dir: W, opp: E },
];

function rotateCW(mask: number): number {
  return ((mask << 1) & 15) | ((mask & 8) >> 3);
}

function rotateTimes(mask: number, times: number): number {
  let out = mask;
  const count = ((times % 4) + 4) % 4;
  for (let i = 0; i < count; i += 1) {
    out = rotateCW(out);
  }
  return out;
}

function randomInt(maxExclusive: number): number {
  return Math.floor(Math.random() * maxExclusive);
}

function shuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function cellIndex(r: number, c: number): number {
  return r * GRID_SIZE + c;
}

function dirBitBetween(r1: number, c1: number, r2: number, c2: number): number {
  if (r2 === r1 - 1 && c2 === c1) return N;
  if (r2 === r1 && c2 === c1 + 1) return E;
  if (r2 === r1 + 1 && c2 === c1) return S;
  return W;
}

interface Coord {
  r: number;
  c: number;
}

function buildFallbackPath(startRow: number, endRow: number): Coord[] {
  const path: Coord[] = [];
  const rowStep = startRow <= endRow ? 1 : -1;
  const midTarget = startRow === endRow ? (startRow === 0 ? 2 : 0) : endRow;
  const midStep = startRow <= midTarget ? 1 : -1;

  // Go down/up in col 0 -> right to col 1 -> across to col 2 -> right to col 3
  path.push({ r: startRow, c: 0 });
  for (let r = startRow + rowStep; r !== midTarget + rowStep; r += rowStep) {
    if (r < 0 || r >= GRID_SIZE) break;
    path.push({ r, c: 0 });
  }
  const curRow = path[path.length - 1].r;
  path.push({ r: curRow, c: 1 });
  const backTarget = endRow === curRow ? (curRow === 0 ? 2 : 0) : endRow;
  const backStep = curRow <= backTarget ? 1 : -1;
  if (curRow !== backTarget) {
    for (let r = curRow + backStep; r !== backTarget + backStep; r += backStep) {
      if (r < 0 || r >= GRID_SIZE) break;
      path.push({ r, c: 1 });
    }
  }
  const col1Row = path[path.length - 1].r;
  path.push({ r: col1Row, c: 2 });
  if (col1Row !== endRow) {
    const endStep = col1Row < endRow ? 1 : -1;
    for (let r = col1Row + endStep; r !== endRow + endStep; r += endStep) {
      path.push({ r, c: 2 });
    }
  }
  path.push({ r: endRow, c: 3 });

  // Deduplicate safety guard (midStep unused otherwise)
  void midStep;
  return path;
}

function findPath(startRow: number, endRow: number): Coord[] {
  const minLen = 7;
  const maxLen = 11;
  const visited = new Set<number>([cellIndex(startRow, 0)]);
  const path: Coord[] = [{ r: startRow, c: 0 }];
  let budget = 2500;

  const dfs = (r: number, c: number): boolean => {
    budget -= 1;
    if (budget <= 0) {
      return false;
    }
    if (r === endRow && c === GRID_SIZE - 1) {
      return path.length >= minLen && path.length <= maxLen;
    }
    if (path.length >= maxLen) {
      return false;
    }

    const dirs = shuffle(DIRECTIONS);
    for (const d of dirs) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) {
        continue;
      }
      const key = cellIndex(nr, nc);
      if (visited.has(key)) {
        continue;
      }
      visited.add(key);
      path.push({ r: nr, c: nc });
      if (dfs(nr, nc)) {
        return true;
      }
      path.pop();
      visited.delete(key);
    }
    return false;
  };

  if (dfs(startRow, 0)) {
    return path;
  }
  return buildFallbackPath(startRow, endRow);
}

interface FlowState {
  filled: Set<number>;
  reachedExit: boolean;
}

function computeFlow(
  grid: readonly number[],
  startRow: number,
  endRow: number,
): FlowState {
  const filled = new Set<number>();
  const startIdx = cellIndex(startRow, 0);
  if ((grid[startIdx] & W) === 0) {
    return { filled, reachedExit: false };
  }

  const queue: Coord[] = [{ r: startRow, c: 0 }];
  filled.add(startIdx);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const mask = grid[cellIndex(curr.r, curr.c)];
    for (const d of DIRECTIONS) {
      if ((mask & d.dir) === 0) {
        continue;
      }
      const nr = curr.r + d.dr;
      const nc = curr.c + d.dc;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) {
        continue;
      }
      const nIdx = cellIndex(nr, nc);
      if (filled.has(nIdx)) {
        continue;
      }
      if ((grid[nIdx] & d.opp) !== 0) {
        filled.add(nIdx);
        queue.push({ r: nr, c: nc });
      }
    }
  }

  const endIdx = cellIndex(endRow, GRID_SIZE - 1);
  const reachedExit = filled.has(endIdx) && (grid[endIdx] & E) !== 0;
  return { filled, reachedExit };
}

interface PipePuzzle {
  startRow: number;
  endRow: number;
  initialGrid: number[];
}

function generatePipePuzzle(): PipePuzzle {
  const startRow = randomInt(GRID_SIZE);
  const endRow = randomInt(GRID_SIZE);
  const path = findPath(startRow, endRow);
  const solution = Array<number>(GRID_SIZE * GRID_SIZE).fill(0);
  const pathIndices = new Set<number>();

  for (let i = 0; i < path.length; i += 1) {
    const curr = path[i];
    const idx = cellIndex(curr.r, curr.c);
    pathIndices.add(idx);
    let mask = 0;
    if (i === 0) {
      mask |= W;
    } else {
      const prev = path[i - 1];
      mask |= dirBitBetween(curr.r, curr.c, prev.r, prev.c);
    }
    if (i === path.length - 1) {
      mask |= E;
    } else {
      const next = path[i + 1];
      mask |= dirBitBetween(curr.r, curr.c, next.r, next.c);
    }
    solution[idx] = mask;
  }

  for (let i = 0; i < solution.length; i += 1) {
    if (solution[i] === 0) {
      solution[i] = DECOY_MASKS[randomInt(DECOY_MASKS.length)];
    }
  }

  const pathIdxList = Array.from(pathIndices);
  let initialGrid = [...solution];

  for (let attempt = 0; attempt < 20; attempt += 1) {
    initialGrid = solution.map((mask) => rotateTimes(mask, randomInt(4)));
    let changedPathCount = 0;
    for (const pIdx of pathIdxList) {
      if (initialGrid[pIdx] !== solution[pIdx]) {
        changedPathCount += 1;
      }
    }

    if (changedPathCount < 5) {
      const toRotate = shuffle(pathIdxList);
      for (const pIdx of toRotate) {
        if (changedPathCount >= 5) {
          break;
        }
        if (initialGrid[pIdx] === solution[pIdx]) {
          initialGrid[pIdx] = rotateCW(initialGrid[pIdx]);
          changedPathCount += 1;
        }
      }
    }

    if (!computeFlow(initialGrid, startRow, endRow).reachedExit) {
      return { startRow, endRow, initialGrid };
    }
  }

  // Guaranteed broken entry/exit fallback
  const endIdx = cellIndex(endRow, GRID_SIZE - 1);
  if ((initialGrid[endIdx] & E) !== 0) {
    initialGrid[endIdx] = rotateCW(initialGrid[endIdx]);
  }
  return { startRow, endRow, initialGrid };
}

export function PipesMinigame({ onComplete }: MinigameProps) {
  const [puzzle] = useState<PipePuzzle>(generatePipePuzzle);
  const [grid, setGrid] = useState<number[]>(puzzle.initialGrid);
  const [solved, setSolved] = useState(false);

  const completedRef = useRef(false);

  const flow = useMemo(
    () => computeFlow(grid, puzzle.startRow, puzzle.endRow),
    [grid, puzzle.endRow, puzzle.startRow],
  );

  const handleRotate = (index: number) => {
    if (completedRef.current || solved) {
      return;
    }

    const next = [...grid];
    next[index] = rotateCW(next[index]);
    setGrid(next);

    const nextFlow = computeFlow(next, puzzle.startRow, puzzle.endRow);
    if (nextFlow.reachedExit) {
      completedRef.current = true;
      setSolved(true);
      onComplete();
    } else {
      haptics.minigameSequenceStep();
    }
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md select-none">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant">
          COLLEGA IN → OUT
        </span>
        <span
          className={`font-code text-label-sm uppercase ${
            solved ? 'text-success' : 'text-on-surface'
          }`}
        >
          {solved ? 'FLUSSO ATTIVO' : 'RUOTA I TUBI (90°)'}
        </span>
      </div>

      <div className="grid grid-cols-[44px_1fr_44px] items-stretch gap-gutter-xs">
        <div className="grid grid-rows-4 gap-gutter-xs">
          {Array.from({ length: GRID_SIZE }, (_, r) => (
            <div key={`in-${r}`} className="flex items-center justify-center">
              {r === puzzle.startRow && (
                <span className="w-full py-1 rounded border border-success bg-surface-container font-code text-label-sm uppercase text-success text-center">
                  IN
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-gutter-xs bg-background border border-outline rounded-md p-gutter-xs">
          {grid.map((mask, idx) => {
            const isFilled = flow.filled.has(idx);
            const innerColor = isFilled ? '#15803D' : '#141414';
            return (
              <button
                key={idx}
                type="button"
                disabled={solved}
                aria-label={`Tubo riga ${Math.floor(idx / GRID_SIZE) + 1} colonna ${(idx % GRID_SIZE) + 1}`}
                onClick={() => handleRotate(idx)}
                className={`aspect-square w-full bg-surface border rounded p-0 overflow-hidden touch-none transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  isFilled ? 'border-success' : 'border-outline hover:bg-surface-container'
                }`}
              >
                <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
                  {/* Outer casing */}
                  <circle cx="50" cy="50" r="15" fill="#2A2A2A" />
                  {(mask & N) !== 0 && (
                    <line x1="50" y1="50" x2="50" y2="0" stroke="#2A2A2A" strokeWidth="30" />
                  )}
                  {(mask & E) !== 0 && (
                    <line x1="50" y1="50" x2="100" y2="50" stroke="#2A2A2A" strokeWidth="30" />
                  )}
                  {(mask & S) !== 0 && (
                    <line x1="50" y1="50" x2="50" y2="100" stroke="#2A2A2A" strokeWidth="30" />
                  )}
                  {(mask & W) !== 0 && (
                    <line x1="50" y1="50" x2="0" y2="50" stroke="#2A2A2A" strokeWidth="30" />
                  )}

                  {/* Inner channel */}
                  <circle cx="50" cy="50" r="9" fill={innerColor} />
                  {(mask & N) !== 0 && (
                    <line x1="50" y1="50" x2="50" y2="0" stroke={innerColor} strokeWidth="18" />
                  )}
                  {(mask & E) !== 0 && (
                    <line x1="50" y1="50" x2="100" y2="50" stroke={innerColor} strokeWidth="18" />
                  )}
                  {(mask & S) !== 0 && (
                    <line x1="50" y1="50" x2="50" y2="100" stroke={innerColor} strokeWidth="18" />
                  )}
                  {(mask & W) !== 0 && (
                    <line x1="50" y1="50" x2="0" y2="50" stroke={innerColor} strokeWidth="18" />
                  )}
                </svg>
              </button>
            );
          })}
        </div>

        <div className="grid grid-rows-4 gap-gutter-xs">
          {Array.from({ length: GRID_SIZE }, (_, r) => (
            <div key={`out-${r}`} className="flex items-center justify-center">
              {r === puzzle.endRow && (
                <span
                  className={`w-full py-1 rounded border font-code text-label-sm uppercase text-center ${
                    solved
                      ? 'border-success bg-success text-on-success'
                      : 'border-outline bg-surface-container text-on-surface-variant'
                  }`}
                >
                  OUT
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      <p className="font-code text-label-sm uppercase text-on-surface-variant text-center">
        TOCCA UN RACCORDO PER RUOTARLO DI 90°
      </p>
    </div>
  );
}

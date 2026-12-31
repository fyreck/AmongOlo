function trigger(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Silent fallback when blocked or unsupported
    }
  }
}

const HOLD_PATTERNS = [15, 20, 25, 35, 45] as const;
const DEAD_HOLD_PATTERNS = [20, 25, 35, 50] as const;

export const haptics = {
  // Micro UI / Lobby / Home
  tap: () => trigger(15),
  arm: () => trigger(15),
  confirm: () => trigger(60),
  error: () => trigger([40, 40, 40]),

  // Minigames
  minigameStep: () => trigger(20),
  minigameSequenceStep: () => trigger(15),
  minigameError: () => trigger(40),
  minigameComplete: () => trigger([140, 80, 240]),
  holdTick: (step: 0 | 1 | 2 | 3 | 4) => trigger(HOLD_PATTERNS[step]),
  shakeTick: () => trigger(12),
  simonPad: (padIndex: number) => trigger(18 + padIndex * 8),
  swipeTick: () => trigger(14),

  // Crew & Impostor Gameplay
  deadHoldTick: (step: 0 | 1 | 2 | 3) => trigger(DEAD_HOLD_PATTERNS[step]),
  deadConfirm: () => trigger([120, 60, 120]),
  killReady: () => trigger(35),
  killRecorded: () => trigger(45),
  sabotageStarted: () => trigger([50, 40, 50]),
  sabotagePulse: () => trigger([200, 150, 200]),
  sabotageDefuseToggle: () => trigger(50),
  sabotageDefused: () => trigger([40, 50, 80]),

  // Meetings, Voting & Transitions
  roundStart: () => trigger(70),
  meetingStart: () => trigger([400, 150, 400]),
  voteCast: () => trigger(35),
  tenSecondsWarning: () => trigger([30, 40, 30]),
  victory: () => trigger([60, 50, 60, 50, 140]),
  defeat: () => trigger([200, 100, 200]),
};

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let sharedAudioContext: AudioContext | null = null;
let sirenLoopTimer: number | null = null;
let activeLoopNodes: {
  oscillator: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
} | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }

  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }

  const win = window as WindowWithWebkitAudio;
  const AudioCtor = window.AudioContext ?? win.webkitAudioContext;
  if (!AudioCtor) {
    return null;
  }

  sharedAudioContext = new AudioCtor();
  return sharedAudioContext;
}

export async function unlockSirenAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) {
    return false;
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Play a silent 1-sample buffer to unlock audio playback on iOS Safari
    const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(ctx.destination);
    source.start(0);

    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export async function playSynthesizedSiren(durationMs = 1800): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime;
    const durationSec = Math.max(0.4, durationMs / 1000);

    const oscillator = ctx.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(420, now);

    const cycleStops = [
      { t: 0.25, f: 780 },
      { t: 0.5, f: 420 },
      { t: 0.75, f: 780 },
      { t: 1, f: 420 },
    ];
    for (const stop of cycleStops) {
      oscillator.frequency.linearRampToValueAtTime(
        stop.f,
        now + durationSec * stop.t,
      );
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.Q.setValueAtTime(1.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
    gain.gain.setValueAtTime(0.18, Math.max(now + 0.1, now + durationSec - 0.12));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    oscillator.onended = () => {
      oscillator.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    oscillator.start(now);
    oscillator.stop(now + durationSec + 0.02);
  } catch {
    // Ignore audio errors when device denies playback
  }
}

export function stopSirenLoop(): void {
  if (sirenLoopTimer !== null) {
    window.clearInterval(sirenLoopTimer);
    sirenLoopTimer = null;
  }

  if (activeLoopNodes) {
    try {
      activeLoopNodes.oscillator.stop();
    } catch {
      // Already stopped
    }
    try {
      activeLoopNodes.oscillator.disconnect();
      activeLoopNodes.filter.disconnect();
      activeLoopNodes.gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeLoopNodes = null;
  }
}

export async function startSirenLoop(): Promise<void> {
  if (activeLoopNodes || sirenLoopTimer !== null) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(420, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.Q.setValueAtTime(1.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.1);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(now);

    activeLoopNodes = { oscillator, filter, gain };

    let rising = true;
    const sweep = () => {
      if (!activeLoopNodes) {
        return;
      }
      const t = ctx.currentTime;
      const target = rising ? 780 : 420;
      rising = !rising;
      activeLoopNodes.oscillator.frequency.cancelScheduledValues(t);
      activeLoopNodes.oscillator.frequency.setValueAtTime(
        activeLoopNodes.oscillator.frequency.value,
        t,
      );
      activeLoopNodes.oscillator.frequency.linearRampToValueAtTime(target, t + 0.65);
    };

    sweep();
    sirenLoopTimer = window.setInterval(sweep, 700);
  } catch {
    stopSirenLoop();
  }
}

export async function playMeetingAlarm(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime;
    const tones = [
      { start: 0, end: 0.28, freq: 580 },
      { start: 0.36, end: 0.72, freq: 440 },
    ];

    for (const tone of tones) {
      const oscillator = ctx.createOscillator();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(tone.freq, now + tone.start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + tone.start);
      gain.gain.exponentialRampToValueAtTime(0.25, now + tone.start + 0.03);
      gain.gain.setValueAtTime(0.25, now + tone.end - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.end);

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };

      oscillator.start(now + tone.start);
      oscillator.stop(now + tone.end + 0.02);
    }
  } catch {
    // Ignore audio errors when device denies playback
  }
}

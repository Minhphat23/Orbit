"use client";

const SOUND_STORAGE_KEY = "kabanio-sound-muted";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!sharedAudioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return null;
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // ignore
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = "sine",
  volume = 0.08,
  delaySec = 0
): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

/** Subtle crisp tap sound on tab / button interactions */
export function playClick(): void {
  playTone(620, 0.055, "sine", 0.045);
}

/** Pleasant ascending chime when completing a task or sending kudos */
export function playSuccess(): void {
  playTone(587.33, 0.14, "sine", 0.075, 0); // D5
  playTone(880, 0.22, "sine", 0.08, 0.09); // A5
}

/** Warm resonant bell when Pomodoro finishes */
export function playBell(): void {
  playTone(783.99, 0.45, "triangle", 0.11, 0); // G5
  playTone(1046.5, 0.65, "sine", 0.09, 0.16); // C6
}

/** Gentle alert when SOS flag is toggled on */
export function playAlert(): void {
  playTone(520, 0.12, "triangle", 0.08, 0);
  playTone(440, 0.18, "triangle", 0.08, 0.13);
}

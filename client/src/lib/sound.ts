const SOUND_KEY = "localforge-sound-enabled";
const HAPTIC_KEY = "localforge-haptic-enabled";

export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SOUND_KEY) === "true";
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SOUND_KEY, String(enabled));
}

export function isHapticEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(HAPTIC_KEY) === "true";
}

export function setHapticEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(HAPTIC_KEY, String(enabled));
}

let ctx: AudioContext | null = null;
function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (ctx && ctx.state !== "closed") return ctx;
  try {
    const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

type Tone = {
  freq: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  decay?: number;
};

function playTones(tones: Tone[]): void {
  const audio = getCtx();
  if (!audio) return;
  if (audio.state === "suspended") {
    audio.resume().catch(() => {});
  }
  const now = audio.currentTime;
  for (const t of tones) {
    const start = now + (t.delay ?? 0);
    const end = start + t.duration;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = t.type ?? "sine";
    osc.frequency.setValueAtTime(t.freq, start);
    const peak = t.gain ?? 0.08;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

function vibrate(pattern: number | number[]): void {
  if (!isHapticEnabled()) return;
  if (typeof navigator === "undefined" || !navigator.vibrate) return;
  try {
    navigator.vibrate(pattern);
  } catch {}
}

export function playClick(): void {
  if (isSoundEnabled()) {
    playTones([{ freq: 880, duration: 0.05, type: "triangle", gain: 0.06 }]);
  }
  vibrate(8);
}

export function playChime(): void {
  if (isSoundEnabled()) {
    playTones([
      { freq: 660, duration: 0.18, type: "sine", gain: 0.07, delay: 0 },
      { freq: 880, duration: 0.22, type: "sine", gain: 0.07, delay: 0.09 },
      { freq: 1100, duration: 0.28, type: "sine", gain: 0.06, delay: 0.18 },
    ]);
  }
  vibrate([10, 40, 16]);
}

export function playTick(): void {
  if (isSoundEnabled()) {
    playTones([
      { freq: 1320, duration: 0.04, type: "triangle", gain: 0.05 },
      { freq: 1760, duration: 0.06, type: "triangle", gain: 0.05, delay: 0.04 },
    ]);
  }
  vibrate(6);
}

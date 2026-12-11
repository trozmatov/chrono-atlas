/** Pure Web Audio API sound synthesizer for ChronoAtlas Interactive Map Quiz (zero MP3 assets). */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    sharedCtx = new AudioCtor();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = "sine",
  gainValue = 0.14,
  delay = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const startAt = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

export function playTick(enabled = true): void {
  if (!enabled) return;
  playTone(880, 0.07, "triangle", 0.11, 0);
}

export function playCorrect(enabled = true): void {
  if (!enabled) return;
  playTone(523.25, 0.14, "sine", 0.16, 0.0); // C5
  playTone(659.25, 0.14, "sine", 0.16, 0.08); // E5
  playTone(783.99, 0.24, "sine", 0.18, 0.16); // G5
}

export function playWrong(enabled = true): void {
  if (!enabled) return;
  playTone(240, 0.18, "sawtooth", 0.1, 0.0);
  playTone(185, 0.28, "sawtooth", 0.11, 0.13);
}

export function playVictory(enabled = true): void {
  if (!enabled) return;
  const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
  const delays = [0.0, 0.11, 0.22, 0.34, 0.52, 0.64];
  const durs = [0.14, 0.14, 0.14, 0.22, 0.14, 0.48];
  notes.forEach((f, i) => {
    playTone(f, durs[i], "triangle", 0.18, delays[i]);
  });
}

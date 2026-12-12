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

export function playDrumroll(enabled = true, durationSec = 1.0): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const hits = Math.max(8, Math.round(durationSec * 15));
  for (let i = 0; i < hits; i++) {
    const progress = i / hits;
    const delay = progress * durationSec;
    const freq = 105 + progress * 55;
    const vol = 0.04 + progress * 0.09;
    playTone(freq, 0.055, "triangle", vol, delay);
    if (i % 2 === 0) {
      playTone(freq * 1.9, 0.03, "square", vol * 0.35, delay + 0.01);
    }
  }
}

export function playPodiumStep(rank: 2 | 3, enabled = true): void {
  if (!enabled) return;
  if (rank === 3) {
    playTone(392.0, 0.14, "triangle", 0.15, 0.0); // G4
    playTone(523.25, 0.24, "triangle", 0.18, 0.11); // C5
  } else {
    playTone(440.0, 0.13, "triangle", 0.16, 0.0); // A4
    playTone(554.37, 0.13, "triangle", 0.17, 0.1); // C#5
    playTone(659.25, 0.26, "triangle", 0.2, 0.2); // E5
  }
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

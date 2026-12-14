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

// ==================== BACKGROUND MUSIC ENGINE (ZERO MP3) ====================

export type QuizMusicMode = "lobby" | "quiz" | "urgent";

interface MusicGroove {
  stepSec: number;
  bass: (number | null)[];
  pluck: (number | null)[];
  brightFilter: number;
}

// 16-step (4/4 16th-note) musical grooves
const MUSIC_GROOVES: Record<QuizMusicMode, MusicGroove> = {
  // Warm C-major / A-minor / F-major / G7 bouncy lobby groove (~108 BPM)
  lobby: {
    stepSec: 60 / 108 / 4,
    brightFilter: 1650,
    bass: [
      130.81, null, null, null, 110.0, null, null, null,
      87.31, null, null, null, 98.0, null, 110.0, null,
    ],
    pluck: [
      523.25, null, 659.25, null, 440.0, null, 523.25, 659.25,
      349.23, null, 440.0, null, 392.0, null, 493.88, null,
    ],
  },
  // Energetic D-minor game-show quiz groove (~124 BPM)
  quiz: {
    stepSec: 60 / 124 / 4,
    brightFilter: 1850,
    bass: [
      73.42, null, 146.83, null, 73.42, null, 110.0, null,
      65.41, null, 130.81, null, 58.27, null, 65.41, null,
    ],
    pluck: [
      293.66, null, 349.23, null, 440.0, null, 349.23, null,
      261.63, null, 329.63, null, 392.0, null, 349.23, 329.63,
    ],
  },
  // Fast D-minor final-5-seconds countdown groove (~148 BPM)
  urgent: {
    stepSec: 60 / 148 / 4,
    brightFilter: 2250,
    bass: [
      73.42, null, 146.83, null, 87.31, null, 174.61, null,
      82.41, null, 164.81, null, 98.0, null, 146.83, null,
    ],
    pluck: [
      440.0, 587.33, 523.25, 587.33, 440.0, 587.33, 659.25, 587.33,
      392.0, 523.25, 587.33, 523.25, 440.0, 659.25, 698.46, 880.0,
    ],
  },
};

let activeMusicMode: QuizMusicMode | null = null;
let musicIntervalId: number | null = null;
let musicMasterGain: GainNode | null = null;
let musicFilterNode: BiquadFilterNode | null = null;
let musicNextStepTime = 0;
let musicStepIndex = 0;
let gestureListenerAttached = false;

function ensureMusicBus(ctx: AudioContext): GainNode | null {
  if (!musicMasterGain || !musicFilterNode) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.14, ctx.currentTime);

    filter.connect(master);
    master.connect(ctx.destination);
    musicFilterNode = filter;
    musicMasterGain = master;
  }
  return musicFilterNode ? musicMasterGain : null;
}

function scheduleMusicStep(
  ctx: AudioContext,
  when: number,
  stepIdx: number,
  mode: QuizMusicMode
): void {
  ensureMusicBus(ctx);
  if (!musicFilterNode) return;

  const groove = MUSIC_GROOVES[mode];
  const idx = stepIdx % groove.bass.length;
  musicFilterNode.frequency.setTargetAtTime(groove.brightFilter, when, 0.08);

  // Soft kick on beats 0, 4, 8, 12
  if (idx % 4 === 0) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(mode === "urgent" ? 148 : 132, when);
    osc.frequency.exponentialRampToValueAtTime(48, when + 0.09);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(mode === "lobby" ? 0.16 : 0.22, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.12);
    osc.connect(g);
    g.connect(musicFilterNode);
    osc.start(when);
    osc.stop(when + 0.13);
  }

  // Light crisp pulse on offbeats (2, 6, 10, 14)
  if (idx % 4 === 2) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(mode === "urgent" ? 3200 : 2400, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.045, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
    osc.connect(g);
    g.connect(musicFilterNode);
    osc.start(when);
    osc.stop(when + 0.045);
  }

  // Warm triangle bass note
  const bassFreq = groove.bass[idx];
  if (bassFreq) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(bassFreq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.24, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + groove.stepSec * 1.85);
    osc.connect(g);
    g.connect(musicFilterNode);
    osc.start(when);
    osc.stop(when + groove.stepSec * 1.95);
  }

  // Marimba / kalimba-like synth pluck
  const pluckFreq = groove.pluck[idx];
  if (pluckFreq) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = mode === "lobby" ? "sine" : "triangle";
    osc.frequency.setValueAtTime(pluckFreq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(mode === "lobby" ? 0.14 : 0.16, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + groove.stepSec * 1.45);
    osc.connect(g);
    g.connect(musicFilterNode);
    osc.start(when);
    osc.stop(when + groove.stepSec * 1.55);
  }
}

function detachGestureUnlock(): void {
  if (!gestureListenerAttached || typeof window === "undefined") return;
  window.removeEventListener("pointerdown", handleGestureUnlock);
  window.removeEventListener("keydown", handleGestureUnlock);
  gestureListenerAttached = false;
}

function handleGestureUnlock(): void {
  detachGestureUnlock();
  const ctx = getAudioContext();
  if (ctx && activeMusicMode) {
    musicNextStepTime = ctx.currentTime + 0.05;
  }
}

export function startQuizMusic(mode: QuizMusicMode): void {
  if (typeof window === "undefined") return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (activeMusicMode === mode && musicIntervalId !== null) {
    return;
  }

  activeMusicMode = mode;
  const bus = ensureMusicBus(ctx);
  if (bus) {
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(0.14, ctx.currentTime, 0.06);
  }

  if (ctx.state === "suspended" && !gestureListenerAttached) {
    gestureListenerAttached = true;
    window.addEventListener("pointerdown", handleGestureUnlock, { once: true });
    window.addEventListener("keydown", handleGestureUnlock, { once: true });
  }

  if (musicIntervalId === null) {
    musicNextStepTime = ctx.currentTime + 0.04;
    musicStepIndex = 0;
    musicIntervalId = window.setInterval(() => {
      const c = getAudioContext();
      if (!c || !activeMusicMode || c.state !== "running") return;

      const lookahead = 0.12;
      if (musicNextStepTime < c.currentTime - 0.25) {
        musicNextStepTime = c.currentTime + 0.02;
      }
      while (musicNextStepTime < c.currentTime + lookahead) {
        const curMode = activeMusicMode;
        const groove = MUSIC_GROOVES[curMode];
        scheduleMusicStep(c, musicNextStepTime, musicStepIndex, curMode);
        musicNextStepTime += groove.stepSec;
        musicStepIndex += 1;
      }
    }, 50);
  }
}

export function stopQuizMusic(): void {
  activeMusicMode = null;
  detachGestureUnlock();
  if (musicIntervalId !== null) {
    window.clearInterval(musicIntervalId);
    musicIntervalId = null;
  }
  const ctx = sharedCtx;
  if (ctx && musicMasterGain) {
    musicMasterGain.gain.cancelScheduledValues(ctx.currentTime);
    musicMasterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
  }
}

// ==================== MOBILE HAPTIC FEEDBACK (ANDROID + iOS TAPTIC) ====================

let iosSwitchLabelEl: HTMLLabelElement | null = null;

function triggerIosSwitchHaptic(): void {
  if (typeof document === "undefined") return;
  try {
    if (!iosSwitchLabelEl || !iosSwitchLabelEl.isConnected) {
      const label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.style.position = "fixed";
      label.style.top = "-100px";
      label.style.left = "-100px";
      label.style.width = "1px";
      label.style.height = "1px";
      label.style.opacity = "0.01";
      label.style.pointerEvents = "none";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.setAttribute("switch", "");
      label.appendChild(checkbox);
      document.body.appendChild(label);
      iosSwitchLabelEl = label;
    }
    iosSwitchLabelEl.click();
  } catch {
    // ignore unsupported environments
  }
}

export function vibrateTap(): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(45);
      return;
    } catch {
      // fall through
    }
  }
  triggerIosSwitchHaptic();
}

export function vibrateReveal(isCorrect: boolean): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(isCorrect ? [70, 50, 120] : [180, 70, 180]);
      return;
    } catch {
      // fall through
    }
  }
  triggerIosSwitchHaptic();
  if (!isCorrect && typeof window !== "undefined") {
    window.setTimeout(() => {
      triggerIosSwitchHaptic();
    }, 95);
  }
}

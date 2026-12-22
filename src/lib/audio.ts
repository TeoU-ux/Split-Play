// Procedural Web Audio API sound synthesizer with master volume and swappable presets

export type SynthPreset =
  | "arcade"
  | "swiss"
  | "chiptune"
  | "ambient"
  | "modular"
  | "laser";

export interface SynthPresetMeta {
  id: SynthPreset;
  label: string;
  desc: string;
  filterHz: number;
  filterQ: number;
  decayScale: number;
  noiseScale: number;
  waveMap: Partial<Record<OscillatorType, OscillatorType>>;
  /** Optional FM modulator ratio (carrier frequency * fmRatio) */
  fmRatio?: number;
  /** Optional FM deviation scaled by carrier frequency */
  fmDepth?: number;
  /** Optional resonant filter envelope peak multiplier per note */
  filterEnvPeak?: number;
  /** Optional downward/upward sci-fi pitch multiplier when no explicit endFreq is given */
  autoSweepFactor?: number;
  /** Stepped pitch quantization reminiscent of 8-bit hardware pitch registers */
  steppedPitch?: boolean;
  /** Subtle unison detune in cents for analog thickness */
  detuneCents?: number;
}

export const SYNTH_PRESETS: SynthPresetMeta[] = [
  {
    id: "arcade",
    label: "Arcade",
    desc: "Classic cabinet punch",
    filterHz: 6500,
    filterQ: 0.7,
    decayScale: 1,
    noiseScale: 1,
    waveMap: {},
  },
  {
    id: "swiss",
    label: "Swiss",
    desc: "Crisp studio clicks",
    filterHz: 4200,
    filterQ: 0.65,
    decayScale: 0.85,
    noiseScale: 0.65,
    waveMap: {
      square: "triangle",
      sawtooth: "triangle",
    },
  },
  {
    id: "chiptune",
    label: "8-Bit Chiptune",
    desc: "NES pulse & stepped arps",
    filterHz: 9800,
    filterQ: 1.1,
    decayScale: 0.74,
    noiseScale: 1.2,
    waveMap: {
      triangle: "square",
      sine: "square",
    },
    steppedPitch: true,
  },
  {
    id: "ambient",
    label: "Ambient",
    desc: "Warm filtered tones",
    filterHz: 1900,
    filterQ: 0.55,
    decayScale: 1.45,
    noiseScale: 0.25,
    waveMap: {
      square: "sine",
      sawtooth: "triangle",
      triangle: "sine",
    },
  },
  {
    id: "modular",
    label: "Modular Synth",
    desc: "Resonant analog FM patch",
    filterHz: 3600,
    filterQ: 4.2,
    decayScale: 1.12,
    noiseScale: 0.55,
    waveMap: {
      sine: "sawtooth",
      triangle: "sawtooth",
    },
    fmRatio: 2.5,
    fmDepth: 0.34,
    filterEnvPeak: 2.4,
    detuneCents: 9,
  },
  {
    id: "laser",
    label: "Retro Laser",
    desc: "Sci-fi pew & pitch dive",
    filterHz: 8200,
    filterQ: 3.1,
    decayScale: 0.92,
    noiseScale: 0.45,
    waveMap: {
      sine: "sawtooth",
      triangle: "sawtooth",
      square: "sawtooth",
    },
    autoSweepFactor: 0.26,
    filterEnvPeak: 3.0,
  },
];

const PRESET_MAP: Record<SynthPreset, SynthPresetMeta> = SYNTH_PRESETS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SynthPreset, SynthPresetMeta>
);

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let toneFilter: BiquadFilterNode | null = null;
let sfxAnalyser: AnalyserNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

export function getSfxFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
  if (!sfxAnalyser || !audioCtx || audioCtx.state !== "running" || muted || masterVolume <= 0) {
    return false;
  }
  sfxAnalyser.getByteFrequencyData(target);
  return true;
}

export function getSfxTimeDomainData(target: Uint8Array<ArrayBuffer>): boolean {
  if (!sfxAnalyser || !audioCtx || audioCtx.state !== "running" || muted || masterVolume <= 0) {
    return false;
  }
  sfxAnalyser.getByteTimeDomainData(target);
  return true;
}

let muted = false;
let masterVolume = 0.85;
let currentPreset: SynthPreset = "arcade";

function effectiveGain(): number {
  if (muted || masterVolume <= 0) return 0.0001;
  return Math.max(0.0001, Math.min(1, masterVolume));
}

function syncAudioParams(): void {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  if (masterGain) {
    masterGain.gain.setTargetAtTime(effectiveGain(), now, 0.015);
  }
  if (toneFilter) {
    const active = PRESET_MAP[currentPreset];
    toneFilter.frequency.setTargetAtTime(active.filterHz, now, 0.02);
    toneFilter.Q.setTargetAtTime(active.filterQ, now, 0.025);
  }
}

export function setAudioMuted(next: boolean): void {
  muted = Boolean(next);
  syncAudioParams();
}

export function isAudioMuted(): boolean {
  return muted;
}

export function setAudioVolume(next: number): void {
  if (!Number.isFinite(next)) return;
  masterVolume = Math.max(0, Math.min(1, next));
  syncAudioParams();
}

export function getAudioVolume(): number {
  return masterVolume;
}

export function setSynthPreset(next: SynthPreset): void {
  if (PRESET_MAP[next]) {
    currentPreset = next;
    syncAudioParams();
  }
}

export function getSynthPreset(): SynthPreset {
  return currentPreset;
}

export function setAudioSettings(opts: {
  muted?: boolean;
  volume?: number;
  preset?: SynthPreset;
}): void {
  if (typeof opts.muted === "boolean") muted = opts.muted;
  if (typeof opts.volume === "number" && Number.isFinite(opts.volume)) {
    masterVolume = Math.max(0, Math.min(1, opts.volume));
  }
  if (opts.preset && PRESET_MAP[opts.preset]) {
    currentPreset = opts.preset;
  }
  syncAudioParams();
}

function getAudioGraph(): { ctx: AudioContext; out: AudioNode; preset: SynthPresetMeta } | null {
  if (muted || masterVolume <= 0 || typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return null;
    audioCtx = new AudioContextClass();

    toneFilter = audioCtx.createBiquadFilter();
    toneFilter.type = "lowpass";
    toneFilter.frequency.setValueAtTime(PRESET_MAP[currentPreset].filterHz, audioCtx.currentTime);
    toneFilter.Q.setValueAtTime(PRESET_MAP[currentPreset].filterQ, audioCtx.currentTime);

    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
    compressor.knee.setValueAtTime(18, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(6, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.12, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(effectiveGain(), audioCtx.currentTime);

    sfxAnalyser = audioCtx.createAnalyser();
    sfxAnalyser.fftSize = 64;
    sfxAnalyser.smoothingTimeConstant = 0.72;

    toneFilter.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(sfxAnalyser);
    sfxAnalyser.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return { ctx: audioCtx, out: toneFilter!, preset: PRESET_MAP[currentPreset] };
}

export function unlockAudio(): void {
  getAudioGraph();
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = "triangle",
  gainPeak = 0.08,
  endFreq?: number,
  delay = 0
): void {
  const graph = getAudioGraph();
  if (!graph) return;
  const { ctx, out, preset } = graph;
  const scaledDuration = duration * preset.decayScale;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  const mappedType = preset.waveMap[type] ?? type;
  const waveTrim =
    mappedType === "square" ? 0.62 : mappedType === "sawtooth" ? 0.72 : 1;

  const startFreq = Math.max(20, freq);
  const resolvedEndFreq =
    endFreq && endFreq > 0
      ? preset.id === "laser"
        ? endFreq * 0.58
        : endFreq
      : preset.autoSweepFactor
        ? startFreq * preset.autoSweepFactor
        : undefined;

  osc.type = mappedType;
  osc.frequency.setValueAtTime(startFreq, start);
  if (resolvedEndFreq && resolvedEndFreq > 0) {
    const clampedEnd = Math.max(20, resolvedEndFreq);
    if (preset.steppedPitch) {
      // Staircase pitch register transitions for authentic 8-bit chiptune character
      const steps = 4;
      for (let i = 1; i <= steps; i++) {
        const t = start + (scaledDuration * i) / steps;
        const ratio = i / steps;
        const stepFreq = startFreq * Math.pow(clampedEnd / startFreq, ratio);
        osc.frequency.setValueAtTime(Math.max(20, stepFreq), t);
      }
    } else {
      osc.frequency.exponentialRampToValueAtTime(clampedEnd, start + scaledDuration);
    }
  } else if (preset.steppedPitch && scaledDuration >= 0.08) {
    // Subtle quick 8-bit octave blip ornament on sustained notes
    osc.frequency.setValueAtTime(startFreq * 1.5, start + Math.min(0.024, scaledDuration * 0.25));
    osc.frequency.setValueAtTime(startFreq, start + Math.min(0.048, scaledDuration * 0.45));
  }

  // Optional FM modulator oscillator for Modular Synth analog grit
  let fmOsc: OscillatorNode | null = null;
  if (preset.fmRatio && preset.fmDepth) {
    fmOsc = ctx.createOscillator();
    const fmGain = ctx.createGain();
    fmOsc.type = "sine";
    fmOsc.frequency.setValueAtTime(Math.max(20, startFreq * preset.fmRatio), start);
    const peakMod = startFreq * preset.fmDepth;
    fmGain.gain.setValueAtTime(peakMod, start);
    fmGain.gain.exponentialRampToValueAtTime(0.01, start + scaledDuration);
    fmOsc.connect(fmGain);
    fmGain.connect(osc.frequency);
  }

  // Optional slight detuned unison voice for thicker Modular Synth texture
  let unisonOsc: OscillatorNode | null = null;
  if (preset.detuneCents) {
    unisonOsc = ctx.createOscillator();
    unisonOsc.type = mappedType;
    unisonOsc.detune.setValueAtTime(preset.detuneCents, start);
    unisonOsc.frequency.setValueAtTime(startFreq, start);
    if (resolvedEndFreq && resolvedEndFreq > 0) {
      unisonOsc.frequency.exponentialRampToValueAtTime(
        Math.max(20, resolvedEndFreq),
        start + scaledDuration
      );
    }
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(
    gainPeak * waveTrim * (unisonOsc ? 0.65 : 1),
    start + Math.min(0.012, scaledDuration * 0.25)
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, start + scaledDuration);

  // Per-note resonant filter sweep for Modular Synth & Retro Laser
  let voiceOut: AudioNode = gain;
  if (preset.filterEnvPeak) {
    const voiceFilter = ctx.createBiquadFilter();
    voiceFilter.type = "lowpass";
    voiceFilter.Q.setValueAtTime(preset.filterQ * 1.4, start);
    const baseCut = Math.max(180, Math.min(4800, startFreq * 1.6));
    const peakCut = Math.min(14000, baseCut * preset.filterEnvPeak);
    voiceFilter.frequency.setValueAtTime(peakCut, start);
    voiceFilter.frequency.exponentialRampToValueAtTime(
      Math.max(120, baseCut * 0.65),
      start + scaledDuration
    );
    gain.connect(voiceFilter);
    voiceOut = voiceFilter;
  }

  osc.connect(gain);
  if (unisonOsc) unisonOsc.connect(gain);
  voiceOut.connect(out);

  osc.start(start);
  if (fmOsc) fmOsc.start(start);
  if (unisonOsc) unisonOsc.start(start);

  const stopAt = start + scaledDuration + 0.03;
  osc.stop(stopAt);
  if (fmOsc) fmOsc.stop(stopAt);
  if (unisonOsc) unisonOsc.stop(stopAt);
}

function playNoiseBurst(
  duration: number,
  filterFreq: number,
  q = 2,
  gainPeak = 0.05,
  delay = 0
): void {
  const graph = getAudioGraph();
  if (!graph) return;
  const { ctx, out, preset } = graph;
  if (preset.noiseScale <= 0.05) return;

  const start = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.Q.setValueAtTime(q, start);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak * preset.noiseScale, start + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(start);
  src.stop(start + duration + 0.015);
}

/** Crisp mechanical click feedback for buttons, selections, and tile interactions. */
export function playClickFeedback(): void {
  playTone(760, 0.028, "triangle", 0.055, 420);
  playNoiseBurst(0.018, 2200, 3.2, 0.035);
}

/** Classic retro upward pitch-sweep jump / launch effect. */
export function playRetroJump(pitchScale = 1): void {
  const base = 190 * pitchScale;
  const mid = 390 * pitchScale;
  const top = 620 * pitchScale;
  playTone(base, 0.11, "square", 0.055, mid);
  playTone(mid, 0.09, "triangle", 0.055, top, 0.045);
}

/** Sparkling major-chord success chime with harmonic overtone tail. */
export function playSuccessChime(streak = 1): void {
  const semitoneBoost = Math.min(5, Math.max(0, streak - 1));
  const mult = Math.pow(2, semitoneBoost / 12);
  const notes = [523.25 * mult, 659.25 * mult, 783.99 * mult, 1046.5 * mult];
  notes.forEach((n, i) => {
    const delay = i * 0.055;
    playTone(n, 0.22, "triangle", 0.068, undefined, delay);
    playTone(n * 2, 0.14, "sine", 0.028, undefined, delay);
  });
}

export const sfx = {
  click() {
    playClickFeedback();
  },
  tick() {
    playClickFeedback();
  },
  jump(pitchScale = 1) {
    playRetroJump(pitchScale);
  },
  chime(streak = 1) {
    playSuccessChime(streak);
  },
  peg(matched = false) {
    if (matched) {
      playTone(880, 0.1, "triangle", 0.075, 1174.66);
      playTone(1318.5, 0.08, "sine", 0.03, undefined, 0.03);
    } else {
      playTone(340, 0.045, "triangle", 0.042, 290);
    }
  },
  drop() {
    playRetroJump(0.95);
  },
  bounce(matched = false) {
    if (matched) {
      playSuccessChime(1);
    } else {
      playTone(410, 0.055, "square", 0.03, 340);
    }
  },
  pickup() {
    playSuccessChime(2);
  },
  hit() {
    playTone(135, 0.15, "sawtooth", 0.085, 48);
    playNoiseBurst(0.11, 320, 1.2, 0.065);
  },
  flip() {
    playTone(540, 0.045, "sine", 0.04, 680);
    playNoiseBurst(0.015, 1800, 2.5, 0.02);
  },
  match(streak = 1) {
    playSuccessChime(streak);
  },
  miss() {
    playTone(220, 0.12, "sawtooth", 0.048, 155);
    playTone(165, 0.14, "square", 0.03, 120, 0.06);
  },
  victory() {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((n, i) => {
      playTone(n, 0.24, "triangle", 0.072, undefined, i * 0.07);
      playTone(n * 2, 0.14, "sine", 0.024, undefined, i * 0.07);
    });
  },
  gameOver() {
    playTone(280, 0.18, "triangle", 0.07, 190);
    playTone(190, 0.28, "triangle", 0.065, 108, 0.13);
  },
};

// Procedural Web Audio API chill background music synthesizer
// Zero API keys, zero external files, real reverb/delay/filter DSP.

export type MusicMood = "lofi" | "minimal" | "synth" | "rain";

export interface MusicMoodMeta {
  id: MusicMood;
  label: string;
  desc: string;
  bpm: number;
}

export const MUSIC_MOODS: MusicMoodMeta[] = [
  { id: "lofi", label: "Lo-Fi Rhodes", desc: "Warm electric chords", bpm: 72 },
  { id: "minimal", label: "Swiss Minimal", desc: "Soft drifting bells", bpm: 60 },
  { id: "synth", label: "Midnight Synth", desc: "Slow analog pads", bpm: 56 },
  { id: "rain", label: "Rain & Keys", desc: "Soft rain + piano", bpm: 64 },
];

// Musical chords in Hz
const CHORDS_LOFI: number[][] = [
  [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
  [164.81, 196.0, 246.94, 293.66, 392.0], // Em7
  [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
  [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
];

const CHORDS_SYNTH: number[][] = [
  [110.0, 164.81, 220.0, 261.63, 329.63], // Am9
  [87.31, 130.81, 174.61, 220.0, 261.63], // Fmaj7
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
  [98.0, 146.83, 196.0, 246.94, 293.66], // G6
];

const SCALE_MINIMAL = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
const SCALE_RAIN = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25];

let ctx: AudioContext | null = null;
let musicGain: GainNode | null = null;
let musicAnalyser: AnalyserNode | null = null;
let dryBus: GainNode | null = null;
let wetBus: GainNode | null = null;
let rainSource: AudioBufferSourceNode | null = null;
let rainGain: GainNode | null = null;
let vinylSource: AudioBufferSourceNode | null = null;
let vinylGain: GainNode | null = null;
let lfoOsc: OscillatorNode | null = null;
let stepTimer: number | null = null;

export function getMusicFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
  if (!musicAnalyser || !ctx || ctx.state !== "running" || !playing || globalMuted || volume <= 0) {
    return false;
  }
  musicAnalyser.getByteFrequencyData(target);
  return true;
}

export function getMusicTimeDomainData(target: Uint8Array<ArrayBuffer>): boolean {
  if (!musicAnalyser || !ctx || ctx.state !== "running" || !playing || globalMuted || volume <= 0) {
    return false;
  }
  musicAnalyser.getByteTimeDomainData(target);
  return true;
}

let playing = false;
let globalMuted = false;
let volume = 0.42;
let currentMood: MusicMood = "lofi";
let stepIndex = 0;

function createReverbImpulse(audioCtx: AudioContext, seconds = 2.8, decay = 2.4): AudioBuffer {
  const rate = audioCtx.sampleRate;
  const len = Math.floor(rate * seconds);
  const impulse = audioCtx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
  }
  return impulse;
}

function createNoiseLoop(audioCtx: AudioContext, mode: "pink" | "vinyl"): AudioBuffer {
  const seconds = mode === "pink" ? 4 : 3;
  const len = audioCtx.sampleRate * seconds;
  const buffer = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    if (mode === "pink") {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }
    } else {
      for (let i = 0; i < len; i++) {
        const crackle = Math.random() > 0.99945 ? (Math.random() * 2 - 1) * 0.35 : 0;
        const hiss = (Math.random() * 2 - 1) * 0.008;
        data[i] = crackle + hiss;
      }
    }
  }
  return buffer;
}

function ensureGraph(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;

    ctx = new AudioContextClass();

    musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.setValueAtTime(2400, ctx.currentTime);
    masterFilter.Q.setValueAtTime(0.6, ctx.currentTime);

    // Gentle breathing filter LFO
    lfoOsc = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfoOsc.type = "sine";
    lfoOsc.frequency.setValueAtTime(0.08, ctx.currentTime);
    lfoGain.gain.setValueAtTime(420, ctx.currentTime);
    lfoOsc.connect(lfoGain);
    lfoGain.connect(masterFilter.frequency);
    lfoOsc.start();

    dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.75, ctx.currentTime);

    wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.55, ctx.currentTime);

    const reverb = ctx.createConvolver();
    reverb.buffer = createReverbImpulse(ctx, 2.9, 2.5);

    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.38, ctx.currentTime);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.32, ctx.currentTime);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = "lowpass";
    delayFilter.frequency.setValueAtTime(1600, ctx.currentTime);

    delay.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayFilter.connect(reverb);

    dryBus.connect(masterFilter);
    wetBus.connect(delay);
    wetBus.connect(reverb);
    reverb.connect(masterFilter);

    musicAnalyser = ctx.createAnalyser();
    musicAnalyser.fftSize = 64;
    musicAnalyser.smoothingTimeConstant = 0.78;

    masterFilter.connect(musicGain);
    musicGain.connect(musicAnalyser);
    musicAnalyser.connect(ctx.destination);

    // Texture beds: Soft Rain (pink noise) + Vinyl crackle
    rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.setValueAtTime(920, ctx.currentTime);
    rainFilter.Q.setValueAtTime(0.45, ctx.currentTime);
    rainSource = ctx.createBufferSource();
    rainSource.buffer = createNoiseLoop(ctx, "pink");
    rainSource.loop = true;
    rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(musicGain);
    rainSource.start();

    vinylGain = ctx.createGain();
    vinylGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    const vinylFilter = ctx.createBiquadFilter();
    vinylFilter.type = "highpass";
    vinylFilter.frequency.setValueAtTime(1400, ctx.currentTime);
    vinylSource = ctx.createBufferSource();
    vinylSource.buffer = createNoiseLoop(ctx, "vinyl");
    vinylSource.loop = true;
    vinylSource.connect(vinylFilter);
    vinylFilter.connect(vinylGain);
    vinylGain.connect(musicGain);
    vinylSource.start();
  }

  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function targetMasterGain(): number {
  if (!playing || globalMuted || volume <= 0) return 0.0001;
  return Math.max(0.0001, Math.min(0.65, volume * 0.55));
}

function syncGains(): void {
  if (!ctx || !musicGain || !rainGain || !vinylGain) return;
  const now = ctx.currentTime;
  musicGain.gain.setTargetAtTime(targetMasterGain(), now, 0.25);
  rainGain.gain.setTargetAtTime(
    playing && currentMood === "rain" ? 0.36 : 0.0001,
    now,
    0.45
  );
  vinylGain.gain.setTargetAtTime(
    playing && currentMood === "lofi" ? 0.22 : 0.0001,
    now,
    0.4
  );
}

function playSoftNote(
  freq: number,
  duration: number,
  peak: number,
  type: OscillatorType = "sine",
  detune = 0,
  wetMix = 0.6,
  delay = 0
): void {
  if (!ctx || !dryBus || !wetBus || !playing) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.detune.setValueAtTime(detune, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.18, duration * 0.22));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  const drySend = ctx.createGain();
  drySend.gain.setValueAtTime(1 - wetMix * 0.5, start);
  const wetSend = ctx.createGain();
  wetSend.gain.setValueAtTime(wetMix, start);

  osc.connect(gain);
  gain.connect(drySend);
  gain.connect(wetSend);
  drySend.connect(dryBus);
  wetSend.connect(wetBus);

  osc.start(start);
  osc.stop(start + duration + 0.08);
}

function scheduleTick(): void {
  if (!playing) return;
  const c = ensureGraph();
  if (!c) return;

  const beatMs =
    currentMood === "lofi"
      ? (60 / 72) * 1000
      : currentMood === "minimal"
        ? (60 / 60) * 1000
        : currentMood === "synth"
          ? (60 / 56) * 1000
          : (60 / 64) * 1000;

  if (currentMood === "lofi") {
    // 1 chord every 4 beats with gentle electric piano voicing + subtle top melody
    const barBeat = stepIndex % 4;
    const chordIdx = Math.floor(stepIndex / 4) % CHORDS_LOFI.length;
    const chord = CHORDS_LOFI[chordIdx];

    if (barBeat === 0) {
      // Soft Rhodes chord swell
      chord.forEach((hz, i) => {
        playSoftNote(hz, (beatMs / 1000) * 3.8, 0.055, "triangle", (i - 2) * 4, 0.65, i * 0.035);
      });
      // Soft sub bass root
      playSoftNote(chord[0] * 0.5, (beatMs / 1000) * 3.6, 0.09, "sine", 0, 0.15);
    }
    if (barBeat === 2 && Math.random() < 0.78) {
      const note = chord[Math.floor(Math.random() * chord.length)] * 2;
      playSoftNote(note, (beatMs / 1000) * 1.9, 0.035, "sine", 2, 0.75);
    }
    if (barBeat === 3 && Math.random() < 0.5) {
      const note = chord[(chordIdx + 2) % chord.length] * 2;
      playSoftNote(note, (beatMs / 1000) * 1.2, 0.028, "sine", -2, 0.75, 0.16);
    }
  } else if (currentMood === "minimal") {
    // Sparse crystalline ambient bells with generous reverb
    const rootIdx = Math.floor(stepIndex / 8) % 4;
    const rootHz = [130.81, 146.83, 110.0, 164.81][rootIdx];
    if (stepIndex % 8 === 0) {
      playSoftNote(rootHz, 6.2, 0.075, "sine", 0, 0.85);
      playSoftNote(rootHz * 1.5, 5.8, 0.04, "sine", 3, 0.9, 0.25);
    }
    if (Math.random() < 0.68) {
      const pick = SCALE_MINIMAL[Math.floor(Math.random() * SCALE_MINIMAL.length)];
      playSoftNote(pick, 3.6, 0.042, "sine", 0, 0.92);
    }
  } else if (currentMood === "synth") {
    const barBeat = stepIndex % 6;
    const chordIdx = Math.floor(stepIndex / 6) % CHORDS_SYNTH.length;
    const chord = CHORDS_SYNTH[chordIdx];
    if (barBeat === 0) {
      chord.forEach((hz, i) => {
        playSoftNote(hz, 6.6, 0.036, "sawtooth", (i % 2 === 0 ? -1 : 1) * 7, 0.85, i * 0.08);
        playSoftNote(hz * 2, 6.0, 0.02, "sine", 4, 0.9, i * 0.1);
      });
      playSoftNote(chord[0] * 0.5, 6.4, 0.085, "triangle", 0, 0.25);
    }
  } else {
    // Soft rain + delicate drifting piano tones
    if (stepIndex % 2 === 0 && Math.random() < 0.72) {
      const note = SCALE_RAIN[Math.floor(Math.random() * SCALE_RAIN.length)];
      playSoftNote(note, 3.8, 0.048, "triangle", 0, 0.82);
      if (Math.random() < 0.35) {
        playSoftNote(note * 1.5, 2.8, 0.024, "sine", 2, 0.88, 0.32);
      }
    }
    if (stepIndex % 8 === 0) {
      playSoftNote(110, 5.2, 0.055, "sine", 0, 0.45);
    }
  }

  stepIndex++;
  stepTimer = window.setTimeout(scheduleTick, beatMs);
}

export function startBackgroundMusic(): void {
  if (playing) {
    syncGains();
    return;
  }
  const c = ensureGraph();
  if (!c) return;
  playing = true;
  stepIndex = 0;
  syncGains();
  if (stepTimer !== null) window.clearTimeout(stepTimer);
  scheduleTick();
}

export function stopBackgroundMusic(): void {
  playing = false;
  if (stepTimer !== null) {
    window.clearTimeout(stepTimer);
    stepTimer = null;
  }
  syncGains();
}

export function syncBackgroundMusic(opts: {
  enabled: boolean;
  volume: number;
  mood: MusicMood;
  globalMuted: boolean;
}): void {
  volume = Math.max(0, Math.min(1, opts.volume));
  globalMuted = Boolean(opts.globalMuted);
  const moodChanged = currentMood !== opts.mood;
  currentMood = opts.mood;

  if (opts.enabled && !opts.globalMuted && opts.volume > 0) {
    if (!playing) {
      startBackgroundMusic();
    } else {
      syncGains();
      if (moodChanged) {
        stepIndex = 0;
        if (stepTimer !== null) window.clearTimeout(stepTimer);
        scheduleTick();
      }
    }
  } else {
    stopBackgroundMusic();
  }
}

export function isBackgroundMusicPlaying(): boolean {
  return playing;
}

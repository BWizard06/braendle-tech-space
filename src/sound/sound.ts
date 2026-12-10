/**
 * Generative ambient sound that reacts to the page.
 *
 * Web Audio API only: no audio files, no libraries. Nothing touches `window` or `AudioContext`
 * at import time, so the module is safe to import on the server.
 *
 * All movement comes from LFOs inside the audio graph, not JavaScript timers, so the music
 * cannot stutter when the main thread is busy and an offline render matches the live output.
 */

export type Sound = {
  readonly enabled: boolean;
  /** Call from a user gesture. Creates the AudioContext on first use, fades in over ~3 s. */
  enable(): Promise<void>;
  /** Fades out over ~1 s, then suspends the context. */
  disable(): void;
  toggle(): Promise<boolean>;
  /** Chapter of the page, 0-based. Changes harmony and colour with a 4 to 8 s crossfade. */
  setChapter(index: number, total: number): void;
  /** Progress through the whole page, 0…1. Opens the sound slowly towards the end. */
  setProgress(p: number): void;
  /** 0…1: how much the swarm is moving right now (transitions). Swells the far voices and a low breath of air. */
  setEnergy(e: number): void;
  /** A soft bell from the current harmony. pan −1…1 from the pointer's x position. */
  hover(kind?: 'link' | 'figure' | 'project', pan?: number): void;
  /** A soft low thump with a bell on top. */
  click(pan?: number): void;
  /** A breath of filtered noise for a figure change. intensity 0…1. */
  whoosh(intensity?: number): void;
  /** Contact form result. */
  result(kind: 'success' | 'error'): void;
  dispose(): void;
};

/* ------------------------------------------------------------------------------------------ */
/* Tuning                                                                                     */
/* ------------------------------------------------------------------------------------------ */

/** Overall trim in front of the limiter. `volume: 1` puts the bed at about −24 LUFS. */
const MASTER_LEVEL = 0.78;
/** Amplitude of one pad oscillator before the chapter's own `level`. */
const PAD_LEVEL = 0.059;
/**
 * Amplitude of one mid voice before the chapter's `midLevel`. The mid voices repeat the chord
 * at about 250–660 Hz, so the harmony survives on laptop speakers that drop the low pad.
 */
const MID_LEVEL = 0.014;
/** How far a mid voice sinks in its slow swell, and its distance from the pad's pitch in cents. */
const MID_SWELL_DEPTH = 0.5;
const MID_CENTS = 2;
/** Mid voices above this MIDI note (C5, about 520 Hz) are played softer: the ear is keener there. */
const MID_HIGH_NOTE = 72;
const MID_HIGH_TRIM = 0.7;
/** Amplitude of the sub sine before the chapter's own `sub`. */
const SUB_LEVEL = 0.036;
/** Peak amplitude of one far voice: four sines (250–740 Hz) that swell in and out, mostly in the reverb. */
const FAR_LEVEL = 0.011;
/** How much of the far voices goes straight to the output (the rest is reverb only). */
const FAR_DRY = 0.3;
/** Gain of the reverb return. */
const REVERB_LEVEL = 0.5;
/** Reverb: decay time of the low band (s), length of the impulse (s), silence before it (s). */
const REVERB_RT60 = 4.6;
const REVERB_SECONDS = 4.0;
const REVERB_PREDELAY = 0.024;
/**
 * Shorter reverb for small devices (see smallDevice). The convolver is the most expensive node
 * and its cost grows with the impulse length.
 */
const REVERB_LIGHT_RT60 = 2.2;
const REVERB_LIGHT_SECONDS = 1.6;

/** How far each pad voice sinks in its slow swell: 0 = static, 1 = down to silence. */
const SWELL_DEPTH = 0.4;
/** Periods of the six voice swells in seconds. Pairwise incommensurate: no audible loop. */
const SWELL_PERIODS = [28.9, 46.7, 37.1, 67.3, 54.1, 77.1] as const;
/** Slow beating between the two oscillators of a voice, in Hz (before the chapter's `beat`). */
const BEAT_HZ = [0.13, 0.19, 0.23, 0.29, 0.16, 0.21] as const;
/** Each far voice follows the sum of two LFOs with these periods (s). */
const TWINKLE_A = [18.7, 25.1, 15.9, 32.7] as const;
const TWINKLE_B = [43.3, 30.3, 37.9, 27.1] as const;
const FAR_PAN = [-0.7, 0.55, 0.25, -0.35] as const;
/**
 * Resonance of the two stages of the pad's lowpass, in dB as the Web Audio lowpass wants it:
 * the Q values 0.541 and 1.307 of a fourth-order Butterworth.
 */
const PAD_FILTER_Q = [-5.33, 2.32] as const;
/** Slow filter movement (cents, period s) and common pitch drift (cents, period s). */
const FILTER_LFO_CENTS = 180;
const FILTER_LFO_PERIOD = 47.7;
const DRIFT_CENTS = 2.5;
const DRIFT_PERIOD = 31.3;
const SUB_LFO_PERIOD = 19.1;

/** setProgress(1): filter opens by this many cents, reverb return and far voices grow. */
const PROGRESS_TONE_CENTS = 500;
const PROGRESS_REVERB = 0.3;
const PROGRESS_FAR = 0.6;
const PROGRESS_AIR = 0.005;
/** setEnergy(1): the far voices and the air swell, the filter opens a little. */
const ENERGY_TONE_CENTS = 300;
const ENERGY_FAR = 1.3;
const ENERGY_AIR = 0.03;
/** Band of the air noise in Hz: low enough that it never hisses. */
const AIR_LOW_HZ = 350;
const AIR_HIGH_HZ = 1400;
/** result('success'): a few seconds of extra light on top of the chord change. */
const GLOW_TONE_CENTS = 400;
const GLOW_FAR = 1.5;

/** Time constants (s). A value reaches 95 % of its target after three time constants. */
const FADE_IN_TAU = 0.9;
const FADE_OUT_TAU = 0.2;
const CHAPTER_IN_TAU = 1.3;
const CHAPTER_OUT_TAU = 2.6;
/** After this many time constants the old chord's fade runs three times faster, freeing its nodes sooner. */
const CHAPTER_OUT_KNEE = 3;
/** Fade time constant for a layer evicted to stay under MAX_LAYERS. */
const CHAPTER_KILL_TAU = 0.03;
/** Chapter changes closer together than this are merged into one (s). */
const CHAPTER_MIN_GAP = 0.8;
const PROGRESS_TAU = 1.5;
/** Energy rises within two seconds and falls more slowly. */
const ENERGY_UP_TAU = 0.7;
const ENERGY_DOWN_TAU = 1.6;
/** At most this many chord layers exist at once (current one plus fading ones). */
const MAX_LAYERS = 3;

/** Interaction levels (amplitude of the main partial). */
const HOVER_LEVEL = 0.05;
const CLICK_BELL_LEVEL = 0.052;
const CLICK_THUMP_LEVEL = 0.09;
const WHOOSH_LEVEL = 0.25;
const SUCCESS_LEVEL = 0.036;
const ERROR_LEVEL = 0.034;
/** How much of the bells and of the thump is sent to the reverb. */
const FX_SEND = 0.5;
const FX_DRY_SEND = 0.08;
/** Hover notes closer together than this are dropped (s); quick ones are also played softer. */
const HOVER_MIN_GAP = 0.14;
const HOVER_FULL_GAP = 0.9;
const HOVER_MAX_VOICES = 6;
const CLICK_MIN_GAP = 0.07;
const CLICK_MAX_VOICES = 3;
const WHOOSH_MIN_GAP = 0.25;
const WHOOSH_MAX_VOICES = 2;
/**
 * Whoosh band: starts at WHOOSH_FROM_HZ, rises to WHOOSH_PEAK_HZ + WHOOSH_SWEEP_HZ × intensity,
 * returns to WHOOSH_TO_HZ; a lowpass at WHOOSH_TOP_HZ removes the hiss.
 */
const WHOOSH_FROM_HZ = 220;
const WHOOSH_PEAK_HZ = 600;
const WHOOSH_SWEEP_HZ = 1400;
const WHOOSH_TO_HZ = 320;
const WHOOSH_TOP_HZ = 3200;
const RESULT_MIN_GAP = 1.2;
const RESULT_MAX_VOICES = 8;

/** Limiter: compressor (dB, ratio, s) followed by a soft clipper with a hard ceiling. */
const LIMIT_THRESHOLD_DB = -7;
const LIMIT_RATIO = 12;
const LIMIT_ATTACK = 0.004;
const LIMIT_RELEASE = 0.3;
/** The clipper is exactly linear below KNEE and can never put out more than CEILING. */
const CLIP_KNEE = 0.45;
const CLIP_CEILING = 0.71;

/* ------------------------------------------------------------------------------------------ */
/* Harmony. One key family (D major), open voicings, so any order of chapters fits.            */
/* ------------------------------------------------------------------------------------------ */

type WaveName = 'warm' | 'full' | 'glass' | 'soft';

type Colour = {
  /** The pad: four to six MIDI notes, low to high, none above F sharp 4 except after success. */
  notes: readonly number[];
  /** Level of each voice, 0…1. */
  levels: readonly number[];
  /** The mid voices (MIDI notes): chord tones between B3 and E5 (A5 after success) that finish the harmony. */
  mid: readonly number[];
  /** Loudness trim of the mid voices. */
  midLevel: number;
  /** The four far voices (MIDI notes): chord tones between B3 and F sharp 5 (A5 after success). */
  far: readonly number[];
  /** Loudness trim of the far voices. */
  farLevel: number;
  subNote: number;
  wave: WaveName;
  /** Lowpass of the pad in Hz: the main brightness control of a chapter. */
  cutoff: number;
  /** Loudness trim of the pad, set so that all chapters measure about the same. */
  level: number;
  sub: number;
  /** Reverb send of the pad, 0…1. */
  send: number;
  /** Stereo spread, 0…1. */
  width: number;
  /** Speed of all slow movement relative to chapter 0. */
  rate: number;
  /** Speed of the beating inside each voice relative to chapter 0. */
  beat: number;
};

/*
 * Wide voicings: below 500 Hz no two simultaneous tones are closer than a minor third, so
 * nothing beats or growls in the low range.
 */
const COLOURS: readonly Colour[] = [
  // 0 greeting: D with a soft third, ninth and octave above.
  {
    notes: [38, 45, 50, 54, 57], levels: [0.7, 0.9, 1, 0.5, 0.85], subNote: 38,
    mid: [64, 69, 74], midLevel: 1.25, far: [69, 74, 76, 78], farLevel: 0.55,
    wave: 'warm', cutoff: 620, level: 1, sub: 1, send: 0.6, width: 0.6, rate: 1, beat: 1,
  },
  // 1 mind: E suspended, fourths on top. Narrow and dim.
  {
    notes: [40, 47, 52, 57, 62], levels: [0.7, 0.85, 0.95, 0.8, 0.55], subNote: 40,
    mid: [66, 71, 76], midLevel: 1, far: [71, 74, 76, 78], farLevel: 0.25,
    wave: 'warm', cutoff: 480, level: 0.98, sub: 0.8, send: 0.7, width: 0.3, rate: 0.85, beat: 0.8,
  },
  // 2 drive: fifths stacked on a low A (A, E, B, F sharp). Slightly brighter and faster.
  {
    notes: [33, 45, 52, 59, 66], levels: [0.45, 0.8, 0.95, 0.85, 0.5], subNote: 33,
    mid: [69, 76], midLevel: 1, far: [66, 69, 76, 78], farLevel: 0.5,
    wave: 'full', cutoff: 660, level: 1.1, sub: 0.9, send: 0.55, width: 0.65, rate: 1.1, beat: 1.1,
  },
  // 3 tools: fourths stacked on F sharp, glass wave. The brightest chapter.
  {
    notes: [42, 47, 52, 57, 62], levels: [0.5, 0.7, 0.9, 0.95, 0.85], subNote: 42,
    mid: [66, 71, 76], midLevel: 1.25, far: [71, 74, 76, 78], farLevel: 0.75,
    wave: 'glass', cutoff: 950, level: 1, sub: 0.45, send: 0.65, width: 0.75, rate: 1, beat: 1,
  },
  // 4 projects: full D major, the ninth on top.
  {
    notes: [38, 45, 50, 54, 57, 62], levels: [0.75, 0.9, 0.95, 0.85, 0.9, 0.6], subNote: 38,
    mid: [66, 69, 76], midLevel: 1, far: [69, 74, 76, 78], farLevel: 0.5,
    wave: 'full', cutoff: 720, level: 0.87, sub: 1.25, send: 0.55, width: 0.7, rate: 1, beat: 1,
  },
  // 5 path: fifths stacked on G, a G major triad above. Widest, most reverb.
  {
    notes: [31, 43, 50, 57, 64], levels: [0.4, 0.8, 0.9, 0.9, 0.7], subNote: 31,
    mid: [67, 71, 74], midLevel: 1, far: [67, 71, 74, 76], farLevel: 0.65,
    wave: 'warm', cutoff: 650, level: 0.9, sub: 0.9, send: 0.85, width: 0.95, rate: 0.9, beat: 0.9,
  },
  // 6 contact: hollow fifths on a low B. Deepest, slowest and darkest.
  {
    notes: [35, 42, 47, 54], levels: [1, 0.95, 0.9, 0.7], subNote: 35,
    mid: [59, 66, 69], midLevel: 2, far: [59, 66, 69, 78], farLevel: 0.1,
    wave: 'warm', cutoff: 360, level: 0.88, sub: 1.5, send: 0.75, width: 0.5, rate: 0.55, beat: 0.5,
  },
];

/** Colour after result('success'): D major an octave above chapter 4. */
const LIGHT: Colour = {
  notes: [50, 57, 62, 66, 69], levels: [0.7, 0.85, 0.95, 0.8, 0.7], subNote: 38,
  mid: [74, 78, 81], midLevel: 1, far: [74, 76, 78, 81], farLevel: 0.75,
  wave: 'glass', cutoff: 1100, level: 0.8, sub: 0.8, send: 0.8, width: 0.85, rate: 1, beat: 1,
};

/** The rising figure of result('success'): MIDI note, delay (s), level, pan. */
const SUCCESS_NOTES: readonly (readonly [number, number, number, number])[] = [
  [62, 0, 0.8, -0.3], [66, 0.13, 0.85, 0.2], [69, 0.27, 0.9, -0.1],
  [74, 0.42, 0.85, 0.35], [78, 0.58, 0.75, -0.25], [81, 0.76, 0.6, 0.1],
];

/** Register (MIDI) of the hover bell per target kind. */
const HOVER_RANGE = {
  link: [62, 76],
  figure: [69, 83],
  project: [54, 69],
} as const;

/* ------------------------------------------------------------------------------------------ */
/* Small helpers                                                                               */
/* ------------------------------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

/** Seeded PRNG, so the reverb impulse and noise are identical on every visit. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Raised-cosine attack, exponential decay, and a cosine fade over the last quarter to exactly 0. */
function envelope(dur: number, attack: number, tau: number): Float32Array {
  const n = Math.max(16, Math.round(dur * 1000) + 1);
  const curve = new Float32Array(n);
  const tail = dur * 0.25;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * dur;
    let v = t < attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack) : Math.exp(-(t - attack) / tau);
    const left = dur - t;
    if (left < tail) v *= 0.5 - 0.5 * Math.cos((Math.PI * left) / tail);
    curve[i] = v;
  }
  curve[0] = 0;
  curve[n - 1] = 0;
  return curve;
}

/** Whoosh envelope: rises slightly faster than it falls, starts and ends at 0. */
function hump(): Float32Array {
  const n = 513;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = Math.sin(Math.PI * Math.pow(i / (n - 1), 0.85));
    curve[i] = s * s;
  }
  curve[0] = 0;
  curve[n - 1] = 0;
  return curve;
}

/** Soft clipper: y = x below the knee, then a tanh shoulder that never passes the ceiling. */
function clipCurve() {
  const n = 4097;
  const curve = new Float32Array(n);
  const room = CLIP_CEILING - CLIP_KNEE;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= CLIP_KNEE ? a : CLIP_KNEE + room * Math.tanh((a - CLIP_KNEE) / room);
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

/** Maps the sum of two LFOs (−1…1) to a sparse 0…1 swell for a far voice. */
function twinkleCurve() {
  const n = 1025;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const u = clamp((x - 0.1) / 0.75, 0, 1);
    curve[i] = u * u * (3 - 2 * u);
  }
  return curve;
}

/**
 * Reverb impulse response: noise that darkens as it decays. Always computed at 48 kHz from a
 * fixed seed and resampled for other device rates, so the room sounds the same everywhere.
 */
function makeImpulse(ctx: BaseAudioContext, seconds: number, rt60: number): AudioBuffer {
  const sr0 = 48000;
  const n0 = Math.floor(sr0 * seconds);
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * seconds);
  const buffer = ctx.createBuffer(2, n, sr);
  const decay = Math.log(1000) / rt60;
  const fadeIn = 0.03;
  const fadeOut = Math.min(0.5, seconds * 0.25);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(0x5c4a12 + ch * 7919);
    const h = new Float32Array(n0);
    let lp = 0;
    let slow = 0;
    let a = 0;
    const b = 1 - Math.exp((-TAU * 110) / sr0);
    let energy = 0;
    let mean = 0;
    for (let i = 0; i < n0; i++) {
      const t = i / sr0;
      if ((i & 63) === 0) {
        // The lowpass closes from 8 kHz to 700 Hz: highs die sooner than lows, like a large room.
        const fc = 700 + 7300 * Math.exp(-t / 0.9);
        a = 1 - Math.exp((-TAU * fc) / sr0);
      }
      const white = rnd() * 2 - 1;
      lp += a * (white - lp);
      slow += b * (lp - slow);
      let v = 0;
      if (t >= REVERB_PREDELAY) {
        const since = t - REVERB_PREDELAY;
        v = (lp - slow) * Math.exp(-decay * since);
        if (since < fadeIn) v *= 0.5 - 0.5 * Math.cos((Math.PI * since) / fadeIn);
        const left = seconds - t;
        if (left < fadeOut) v *= 0.5 - 0.5 * Math.cos((Math.PI * left) / fadeOut);
      }
      h[i] = v;
      mean += v;
    }
    mean /= n0;
    for (let i = 0; i < n0; i++) {
      h[i] -= mean;
      energy += h[i] * h[i];
    }
    // Unit energy at 48 kHz. At other rates, scale by 48000 / rate to keep the same loudness.
    const scale = (1 / Math.sqrt(energy)) * (sr0 / sr);
    const out = buffer.getChannelData(ch);
    if (sr === sr0) {
      for (let i = 0; i < n; i++) out[i] = h[i] * scale;
    } else {
      const step = sr0 / sr;
      for (let i = 0; i < n; i++) {
        const p = i * step;
        const k = Math.floor(p);
        const f = p - k;
        const y0 = h[k > 0 ? k - 1 : 0];
        const y1 = h[k < n0 ? k : n0 - 1];
        const y2 = h[k + 1 < n0 ? k + 1 : n0 - 1];
        const y3 = h[k + 2 < n0 ? k + 2 : n0 - 1];
        // Catmull-Rom interpolation.
        const c1 = 0.5 * (y2 - y0);
        const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
        const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
        out[i] = (((c3 * f + c2) * f + c1) * f + y1) * scale;
      }
    }
  }
  return buffer;
}

/** Phones, tablets and machines with ≤ 4 cores get the short reverb (the convolver is about half the audio CPU). */
function smallDevice(): boolean {
  try {
    const cores = navigator.hardwareConcurrency;
    if (typeof cores === 'number' && cores > 0 && cores <= 4) return true;
    return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/** Four seconds of seamlessly looping pink noise for the whoosh and the air. */
function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * 4);
  const blend = Math.floor(ctx.sampleRate * 0.05);
  const raw = new Float32Array(n + blend);
  const rnd = mulberry32(0x9e3779b9);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let sum = 0;
  for (let i = 0; i < n + blend; i++) {
    const white = rnd() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const v = b0 + b1 + b2 + white * 0.1848;
    raw[i] = v;
    sum += v * v;
  }
  const scale = 0.25 / Math.sqrt(sum / (n + blend));
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) out[i] = raw[i] * scale;
  // Crossfade the 50 ms past the end into the start so the loop point is continuous.
  for (let i = 0; i < blend; i++) {
    const x = ((i / blend) * Math.PI) / 2;
    out[i] = (raw[i] * Math.sin(x) + raw[n + i] * Math.cos(x)) * scale;
  }
  return buffer;
}

/* ------------------------------------------------------------------------------------------ */
/* The audio graph                                                                             */
/* ------------------------------------------------------------------------------------------ */

type Link = readonly [AudioNode, AudioNode | AudioParam];

type Layer = {
  colour: Colour;
  born: number;
  /** When the fade-out started, or −1 while this is the current layer. */
  left: number;
  levelAtLeft: number;
  outTau: number;
  fades: readonly (readonly [GainNode, number])[];
  sources: OscillatorNode[];
  nodes: AudioNode[];
  links: Link[];
};

type Group = 'hover' | 'click' | 'whoosh' | 'result';

type Voice = {
  group: Group;
  out: GainNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  end: number;
};

type Graph = {
  ctx: AudioContext;
  fadeTo(level: number, tau: number): void;
  setColour(colour: Colour): void;
  setProgress(p: number): void;
  setEnergy(e: number): void;
  hover(kind: 'link' | 'figure' | 'project', pan: number): void;
  click(pan: number): void;
  whoosh(intensity: number): void;
  result(kind: 'success' | 'error'): void;
};

/** Slow modulation: one value per render block (~2.7 ms) keeps nodes on the browser's fast path. */
function perBlock(param: AudioParam): void {
  try {
    param.automationRate = 'k-rate';
  } catch {
    /* not supported for this param: stays per-sample, which only costs CPU */
  }
}

function connectTo(from: AudioNode, to: AudioNode | AudioParam): void {
  // The two overloads of connect() cannot be called with a union, hence the branch.
  if (to instanceof AudioNode) from.connect(to);
  else from.connect(to);
}

function disconnectFrom(from: AudioNode, to: AudioNode | AudioParam): void {
  try {
    if (to instanceof AudioNode) from.disconnect(to);
    else from.disconnect(to);
  } catch {
    /* already gone */
  }
}

function buildGraph(ctx: AudioContext, volume: number, first: Colour, progress: number, energy: number): Graph {
  const t0 = ctx.currentTime;
  const rnd = mulberry32(0x51a7e);

  const gain = (value: number): GainNode => {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  };
  const constant = (value: number): ConstantSourceNode => {
    const c = ctx.createConstantSource();
    c.offset.value = value;
    c.start(t0);
    return c;
  };
  const wave = (amps: readonly number[]): PeriodicWave => {
    // Normalised by hand to the power of a unit sine, so every browser gives the same level.
    let power = 0;
    for (const a of amps) power += a * a;
    const k = 1 / Math.sqrt(power);
    const real = new Float32Array(amps.length + 1);
    const imag = new Float32Array(amps.length + 1);
    amps.forEach((a, i) => (imag[i + 1] = a * k));
    return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  };

  /* ---- output: trim, fade, rumble filter, limiter ---- */

  const master = gain(MASTER_LEVEL * volume);
  const fade = gain(0);
  const rumble = ctx.createBiquadFilter();
  rumble.type = 'highpass';
  rumble.frequency.value = 22;
  rumble.Q.value = 0.707;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = LIMIT_THRESHOLD_DB;
  comp.knee.value = 0;
  comp.ratio.value = LIMIT_RATIO;
  comp.attack.value = LIMIT_ATTACK;
  comp.release.value = LIMIT_RELEASE;
  // The Web Audio compressor adds a fixed make-up gain of (1 / curve(1))^0.6. With a hard knee
  // that is exactly this many dB; take it out again so the chain is unity below the threshold.
  const makeupDb = -0.6 * (LIMIT_THRESHOLD_DB - LIMIT_THRESHOLD_DB / LIMIT_RATIO);
  const compTrim = gain(Math.pow(10, -makeupDb / 20));
  const clip = ctx.createWaveShaper();
  clip.curve = clipCurve();
  master.connect(fade);
  fade.connect(rumble);
  rumble.connect(comp);
  comp.connect(compTrim);
  compTrim.connect(clip);
  clip.connect(ctx.destination);

  /* ---- reverb ---- */

  const reverb = ctx.createConvolver();
  reverb.normalize = false;
  reverb.buffer = smallDevice()
    ? makeImpulse(ctx, REVERB_LIGHT_SECONDS, REVERB_LIGHT_RT60)
    : makeImpulse(ctx, REVERB_SECONDS, REVERB_RT60);
  const reverbIn = gain(1);
  const reverbOut = gain(REVERB_LEVEL);
  reverbIn.connect(reverb);
  reverb.connect(reverbOut);
  reverbOut.connect(master);

  /* ---- buses ---- */

  const bedBus = gain(1);
  bedBus.connect(master);
  const farBus = gain(1);
  const farDry = gain(FAR_DRY);
  farBus.connect(farDry);
  farDry.connect(master);
  farBus.connect(reverbIn);
  const fxBus = gain(1);
  const fxSend = gain(FX_SEND);
  fxBus.connect(master);
  fxBus.connect(fxSend);
  fxSend.connect(reverbIn);
  const dryBus = gain(1);
  const drySend = gain(FX_DRY_SEND);
  dryBus.connect(master);
  dryBus.connect(drySend);
  drySend.connect(reverbIn);

  /* ---- controls: progress, energy, glow, speed ---- */

  const progressCtl = constant(progress);
  const energyCtl = constant(energy);
  const glowCtl = constant(0);

  // LFOs. A chapter's `rate` is set on their frequency directly: a control signal on `detune`
  // would force each onto the browser's slow per-sample path.
  const lfos: (readonly [OscillatorNode, number])[] = [];
  const lfo = (period: number, phase: number): OscillatorNode => {
    const o = ctx.createOscillator();
    o.setPeriodicWave(
      ctx.createPeriodicWave(
        new Float32Array([0, Math.sin(phase)]),
        new Float32Array([0, Math.cos(phase)]),
        { disableNormalization: true },
      ),
    );
    o.frequency.value = first.rate / period;
    lfos.push([o, period]);
    o.start(t0);
    return o;
  };
  /** Sends `source × amount` into a parameter (it adds to the parameter's own value). */
  const drive = (source: AudioNode, amount: number, target: AudioNode | AudioParam): GainNode => {
    const g = gain(amount);
    source.connect(g);
    connectTo(g, target);
    return g;
  };

  const swells = SWELL_PERIODS.map((p, i) => lfo(p, i * 2.39996));
  const twinkleShape = twinkleCurve();
  const twinkles = TWINKLE_A.map((p, j) => {
    const shaper = ctx.createWaveShaper();
    shaper.curve = twinkleShape;
    drive(lfo(p, 1.1 + j * 2.39996), 0.5, shaper);
    drive(lfo(TWINKLE_B[j], 4.0 + j * 1.7), 0.5, shaper);
    return shaper;
  });
  const drift = gain(DRIFT_CENTS);
  lfo(DRIFT_PERIOD, 0.7).connect(drift);
  const subLfo = lfo(SUB_LFO_PERIOD, 2.1);

  // Everything that opens or closes the pad filter, summed once and shared by all layers.
  const tone = gain(1);
  drive(lfo(FILTER_LFO_PERIOD, 3.3), FILTER_LFO_CENTS, tone);
  drive(progressCtl, PROGRESS_TONE_CENTS, tone);
  drive(energyCtl, ENERGY_TONE_CENTS, tone);
  drive(glowCtl, GLOW_TONE_CENTS, tone);

  drive(progressCtl, PROGRESS_FAR, farBus.gain);
  drive(energyCtl, ENERGY_FAR, farBus.gain);
  drive(glowCtl, GLOW_FAR, farBus.gain);
  drive(progressCtl, PROGRESS_REVERB * REVERB_LEVEL, reverbOut.gain);

  /* ---- air: a low band of noise, silent until progress or energy lift it ---- */

  const noise = makeNoise(ctx);
  const airSource = ctx.createBufferSource();
  airSource.buffer = noise;
  airSource.loop = true;
  const airHigh = ctx.createBiquadFilter();
  airHigh.type = 'highpass';
  airHigh.frequency.value = AIR_LOW_HZ;
  airHigh.Q.value = 0.5;
  const airLow = ctx.createBiquadFilter();
  airLow.type = 'lowpass';
  airLow.frequency.value = AIR_HIGH_HZ;
  airLow.Q.value = 0.5;
  const air = gain(0);
  airSource.connect(airHigh);
  airHigh.connect(airLow);
  airLow.connect(air);
  air.connect(master);
  drive(air, 0.4, reverbIn);
  drive(progressCtl, PROGRESS_AIR, air.gain);
  drive(energyCtl, ENERGY_AIR, air.gain);
  airSource.start(t0);

  /* ---- chord layers ---- */

  const waves: Record<WaveName, PeriodicWave> = {
    // Strong octave and twelfth, almost nothing above the 4th harmonic: warmth at 150–500 Hz
    // that laptop speakers still play. No 5th or 7th harmonic: they would beat audibly against
    // the equal-tempered thirds of the other voices.
    warm: wave([1, 0.5, 0.28, 0.16, 0, 0.05]),
    full: wave([1, 0.55, 0.35, 0.22, 0, 0.09]),
    // Weak octave, strong twelfth: a glassy tone.
    glass: wave([1, 0.1, 0.3, 0.04]),
    // Mid voices: nearly a sine.
    soft: wave([1, 0.12, 0.03]),
  };
  const layers: Layer[] = [];

  const levelOf = (layer: Layer, now: number): number => {
    if (layer.left < 0) return 1 - Math.exp(-(now - layer.born) / CHAPTER_IN_TAU);
    const gone = (now - layer.left) / layer.outTau;
    return layer.levelAtLeft * Math.exp(-Math.min(gone, CHAPTER_OUT_KNEE) - 3 * Math.max(0, gone - CHAPTER_OUT_KNEE));
  };

  const releaseLayer = (layer: Layer): void => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
    for (const [from, to] of layer.links) disconnectFrom(from, to);
    for (const node of layer.nodes) node.disconnect();
  };

  const leaveLayer = (layer: Layer, now: number, tau: number): void => {
    layer.levelAtLeft = levelOf(layer, now);
    layer.left = now;
    layer.outTau = tau;
    // Slow fade under the new chord, three times faster after CHAPTER_OUT_KNEE time constants.
    for (const [g] of layer.fades) {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, tau);
      g.gain.setTargetAtTime(0, now + tau * CHAPTER_OUT_KNEE, tau / 3);
    }
    // Stop once ~60 dB down; `onended` frees the nodes.
    for (const s of layer.sources) s.stop(now + tau * (CHAPTER_OUT_KNEE + (7 - CHAPTER_OUT_KNEE) / 3) + 0.05);
  };

  const addLayer = (colour: Colour, now: number, instant: boolean): void => {
    const nodes: AudioNode[] = [];
    const sources: OscillatorNode[] = [];
    const links: Link[] = [];
    const keep = <T extends AudioNode>(node: T): T => {
      nodes.push(node);
      return node;
    };
    const link = (from: AudioNode, to: AudioNode | AudioParam): void => {
      connectTo(from, to);
      links.push([from, to]);
    };
    const osc = (shape: PeriodicWave | null, freq: number, cents: number): OscillatorNode => {
      const o = keep(ctx.createOscillator());
      if (shape) o.setPeriodicWave(shape);
      o.frequency.value = freq;
      o.detune.value = cents;
      perBlock(o.detune);
      link(drift, o.detune);
      sources.push(o);
      return o;
    };

    const left = keep(ctx.createStereoPanner());
    left.pan.value = -colour.width;
    const right = keep(ctx.createStereoPanner());
    right.pan.value = colour.width;
    // Pad lowpass: two biquads in series form a 4th-order Butterworth (flat, then −24 dB/oct, no peak).
    const filter = keep(ctx.createBiquadFilter());
    const filter2 = keep(ctx.createBiquadFilter());
    for (const [stage, q] of [[filter, PAD_FILTER_Q[0]], [filter2, PAD_FILTER_Q[1]]] as const) {
      stage.type = 'lowpass';
      stage.frequency.value = colour.cutoff;
      stage.Q.value = q;
      perBlock(stage.detune);
      link(tone, stage.detune);
    }
    left.connect(filter);
    right.connect(filter);
    filter.connect(filter2);
    const dry = keep(gain(0));
    const send = keep(gain(0));
    const far = keep(gain(0));
    filter2.connect(dry);
    filter2.connect(send);
    dry.connect(bedBus);
    send.connect(reverbIn);
    far.connect(farBus);

    // Pad: four to six voices, each two oscillators a few cents apart, one leaning left, one right.
    colour.notes.forEach((note, i) => {
      const f = mtof(note);
      const level = PAD_LEVEL * colour.level * (colour.levels[i] ?? 0.7);
      const cents = (BEAT_HZ[i % BEAT_HZ.length] * colour.beat) / (f * 0.0011552);
      const depth = keep(gain((level * SWELL_DEPTH) / 2));
      link(swells[i % swells.length], depth);
      for (const side of [-1, 1] as const) {
        const o = osc(waves[colour.wave], f, (side * cents) / 2);
        const g = keep(gain(level * (1 - SWELL_DEPTH / 2)));
        depth.connect(g.gain);
        o.connect(g);
        g.connect(side < 0 ? left : right);
      }
    });

    // Mid: one soft voice per chord tone, bypassing the pad's filter. Each swells on a different
    // pad voice's LFO, so the two never move together.
    const midLeft = keep(ctx.createStereoPanner());
    midLeft.pan.value = -colour.width * 0.6;
    const midRight = keep(ctx.createStereoPanner());
    midRight.pan.value = colour.width * 0.6;
    for (const side of [midLeft, midRight]) {
      side.connect(dry);
      side.connect(send);
    }
    colour.mid.forEach((note, j) => {
      const level = MID_LEVEL * colour.midLevel * (note > MID_HIGH_NOTE ? MID_HIGH_TRIM : 1);
      const depth = keep(gain((level * MID_SWELL_DEPTH) / 2));
      link(swells[(j + 3) % swells.length], depth);
      const g = keep(gain(level * (1 - MID_SWELL_DEPTH / 2)));
      depth.connect(g.gain);
      osc(waves.soft, mtof(note), j % 2 ? MID_CENTS : -MID_CENTS).connect(g);
      g.connect(j % 2 ? midRight : midLeft);
    });

    // Sub: one sine on the root, dry, breathing slowly.
    const subLevel = SUB_LEVEL * colour.sub;
    const sub = keep(gain(subLevel * 0.8));
    const subDepth = keep(gain(subLevel * 0.2));
    link(subLfo, subDepth);
    subDepth.connect(sub.gain);
    osc(null, mtof(colour.subNote), 0).connect(sub);
    sub.connect(dry);

    // Far voices: four sines on chord tones, each swelling in and out on its own, mostly reverb.
    twinkles.forEach((twinkle, j) => {
      const note = colour.far[j] ?? colour.mid[0] ?? 69;
      const g = keep(gain(0));
      link(twinkle, g.gain);
      const pan = keep(ctx.createStereoPanner());
      pan.pan.value = FAR_PAN[j] * colour.width;
      osc(null, mtof(note), 0).connect(g);
      g.connect(pan);
      pan.connect(far);
    });

    const fades: (readonly [GainNode, number])[] = [
      [dry, 1],
      [send, colour.send],
      [far, FAR_LEVEL * colour.farLevel],
    ];
    for (const [g, target] of fades) {
      if (instant) g.gain.value = target;
      else g.gain.setTargetAtTime(target, now, CHAPTER_IN_TAU);
    }
    const layer: Layer = {
      colour, born: instant ? now - 60 : now, left: -1, levelAtLeft: 1, outTau: CHAPTER_OUT_TAU,
      fades, sources, nodes, links,
    };
    sources[0].onended = () => releaseLayer(layer);
    for (const s of sources) s.start(now);
    layers.push(layer);
  };

  let colour = first;
  addLayer(first, t0, true);

  const setColour = (next: Colour): void => {
    if (next === colour) return;
    const now = ctx.currentTime;
    colour = next;
    for (const layer of layers) if (layer.left < 0) leaveLayer(layer, now, CHAPTER_OUT_TAU);
    // Never more than MAX_LAYERS: when chapters fly past, the quietest old layer goes quickly.
    const fading = layers.filter((l) => l.outTau > CHAPTER_KILL_TAU);
    while (fading.length > MAX_LAYERS - 1) {
      let quietest = 0;
      for (let i = 1; i < fading.length; i++) {
        if (levelOf(fading[i], now) < levelOf(fading[quietest], now)) quietest = i;
      }
      leaveLayer(fading[quietest], now, CHAPTER_KILL_TAU);
      fading.splice(quietest, 1);
    }
    addLayer(next, now, false);
    for (const [o, period] of lfos) o.frequency.setTargetAtTime(next.rate / period, now, 2);
  };

  /* ---- interaction voices ---- */

  const voices: Voice[] = [];
  const envCache = new Map<string, Float32Array>();
  const env = (dur: number, attack: number, tau: number): Float32Array => {
    const key = `${dur}/${attack}/${tau}`;
    let curve = envCache.get(key);
    if (!curve) {
      curve = envelope(dur, attack, tau);
      envCache.set(key, curve);
    }
    return curve;
  };
  const whooshEnv = hump();
  // The bright part of a bell: octave, twelfth and double octave, gone after a tenth of a second.
  const strikeWave = (() => {
    const real = new Float32Array(5);
    const imag = new Float32Array([0, 0, 0.3, 0.14, 0.05]);
    return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  })();

  const releaseVoice = (voice: Voice): void => {
    const i = voices.indexOf(voice);
    if (i >= 0) voices.splice(i, 1);
    for (const node of voice.nodes) node.disconnect();
  };

  /** A stolen voice fades out quickly instead of being cut, which would click. */
  const STEAL_TAU = 0.04;
  const STEAL_SECONDS = 0.3;
  const stealVoice = (voice: Voice, now: number): void => {
    voice.out.gain.cancelScheduledValues(now);
    voice.out.gain.setTargetAtTime(0, now, STEAL_TAU);
    voice.end = now + STEAL_SECONDS;
    for (const s of voice.sources) s.stop(voice.end);
  };

  const openVoice = (group: Group, max: number, level: number, pan: number, bus: AudioNode, now: number): Voice => {
    const mine = voices.filter((v) => v.group === group && v.end > now + STEAL_SECONDS);
    for (let i = 0; i <= mine.length - max; i++) stealVoice(mine[i], now);
    const out = gain(level);
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1) * 0.8;
    out.connect(panner);
    panner.connect(bus);
    const voice: Voice = { group, out, sources: [], nodes: [out, panner], end: now };
    voices.push(voice);
    return voice;
  };

  /** One partial: oscillator into its own envelope. */
  const partial = (
    voice: Voice, shape: PeriodicWave | null, freq: number, at: number, curve: Float32Array, dur: number,
  ): OscillatorNode => {
    const o = ctx.createOscillator();
    if (shape) o.setPeriodicWave(shape);
    o.frequency.value = freq;
    const e = gain(0);
    e.gain.setValueCurveAtTime(curve, at, dur);
    o.connect(e);
    e.connect(voice.out);
    o.start(at);
    o.stop(at + dur + 0.03);
    voice.sources.push(o);
    voice.nodes.push(o, e);
    if (at + dur + 0.03 > voice.end) {
      voice.end = at + dur + 0.03;
      for (const s of voice.sources) s.onended = null;
      o.onended = () => releaseVoice(voice);
    }
    return o;
  };

  /** A soft bell: a long sine body plus a short brighter strike. */
  const bell = (voice: Voice, midi: number, at: number, dur: number, tau: number, attack: number, strike: boolean): void => {
    const f = mtof(midi);
    partial(voice, null, f, at, env(dur, attack, tau), dur);
    if (strike) partial(voice, strikeWave, f, at, env(0.45, attack * 0.6, 0.07), 0.45);
  };

  /** Tones of the current harmony (pad and mid voices) inside a register. */
  const tones = (lo: number, hi: number): number[] => {
    const classes = new Set([...colour.notes, ...colour.mid].map((n) => n % 12));
    const out: number[] = [];
    for (let m = lo; m <= hi; m++) if (classes.has(m % 12)) out.push(m);
    return out;
  };

  let lastHover = -10;
  let lastHoverNote = 69;
  const hover = (kind: 'link' | 'figure' | 'project', pan: number): void => {
    const now = ctx.currentTime;
    const gap = now - lastHover;
    if (gap < HOVER_MIN_GAP) return;
    lastHover = now;
    const [lo, hi] = HOVER_RANGE[kind];
    const all = tones(lo, hi);
    // Wander: the next note is near the last one but never the same, so no tune can form.
    const near = all.filter((m) => m !== lastHoverNote && Math.abs(m - lastHoverNote) <= 7);
    const pool = near.length > 0 ? near : all;
    const note = pool[Math.floor(rnd() * pool.length)] ?? 69;
    lastHoverNote = note;
    // A pointer sweeping over a list plays softer notes, and high notes are played softer too.
    const quick = clamp((gap - HOVER_MIN_GAP) / (HOVER_FULL_GAP - HOVER_MIN_GAP), 0, 1);
    const level = HOVER_LEVEL * (0.5 + 0.5 * quick) * Math.pow(330 / mtof(note), 0.3);
    const voice = openVoice('hover', HOVER_MAX_VOICES, level, pan, fxBus, now);
    if (kind === 'project') bell(voice, note, now, 3.6, 0.75, 0.022, true);
    else if (kind === 'figure') bell(voice, note, now, 2.6, 0.42, 0.014, true);
    else bell(voice, note, now, 3.0, 0.55, 0.016, true);
  };

  let lastClick = -10;
  const click = (pan: number): void => {
    const now = ctx.currentTime;
    if (now - lastClick < CLICK_MIN_GAP) return;
    lastClick = now;
    let low = colour.subNote;
    while (low < 35) low += 12;
    // Thump: a sine that settles onto the root from a fifth above within 70 ms.
    const thump = openVoice('click', CLICK_MAX_VOICES, CLICK_THUMP_LEVEL, pan * 0.3, dryBus, now);
    const body = partial(thump, null, mtof(low), now, env(0.55, 0.012, 0.1), 0.55);
    body.frequency.setValueAtTime(mtof(low) * 1.5, now);
    body.frequency.exponentialRampToValueAtTime(mtof(low), now + 0.07);
    // Bell: the root again, between A3 and G sharp 4.
    let high = colour.subNote;
    while (high < 57) high += 12;
    const top = openVoice('click', CLICK_MAX_VOICES + 1, CLICK_BELL_LEVEL, pan, fxBus, now);
    bell(top, high, now, 2.6, 0.45, 0.012, true);
  };

  let lastWhoosh = -10;
  let whooshSide = 1;
  const whoosh = (intensity: number): void => {
    const now = ctx.currentTime;
    if (now - lastWhoosh < WHOOSH_MIN_GAP) return;
    lastWhoosh = now;
    const x = clamp(intensity, 0, 1);
    const dur = 1.5 + 1.3 * x;
    whooshSide = -whooshSide;
    const voice = openVoice('whoosh', WHOOSH_MAX_VOICES, WHOOSH_LEVEL * (0.3 + 0.7 * x), 0, fxBus, now);
    const panner = voice.nodes[1] as StereoPannerNode;
    panner.pan.setValueAtTime(-0.6 * whooshSide, now);
    panner.pan.linearRampToValueAtTime(0.6 * whooshSide, now + dur);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(WHOOSH_FROM_HZ, now);
    band.frequency.exponentialRampToValueAtTime(WHOOSH_PEAK_HZ + WHOOSH_SWEEP_HZ * x, now + dur * 0.45);
    band.frequency.exponentialRampToValueAtTime(WHOOSH_TO_HZ, now + dur);
    const top = ctx.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = WHOOSH_TOP_HZ;
    top.Q.value = 0.5;
    const e = gain(0);
    e.gain.setValueCurveAtTime(whooshEnv, now, dur);
    source.connect(band);
    band.connect(top);
    top.connect(e);
    e.connect(voice.out);
    source.start(now, rnd() * 3);
    source.stop(now + dur + 0.03);
    source.onended = () => releaseVoice(voice);
    voice.sources.push(source);
    voice.nodes.push(source, band, top, e);
    voice.end = now + dur + 0.03;
  };

  let lastResult = -10;
  const result = (kind: 'success' | 'error'): void => {
    const now = ctx.currentTime;
    if (now - lastResult < RESULT_MIN_GAP) return;
    lastResult = now;
    if (kind === 'success') {
      // Switch to the LIGHT colour and play a rising bell figure.
      setColour(LIGHT);
      glowCtl.offset.cancelScheduledValues(now);
      glowCtl.offset.setTargetAtTime(1, now, 0.5);
      glowCtl.offset.setTargetAtTime(0, now + 3.5, 2);
      for (const [midi, delay, level, pan] of SUCCESS_NOTES) {
        const amp = SUCCESS_LEVEL * level * Math.pow(440 / mtof(midi), 0.3);
        const voice = openVoice('result', RESULT_MAX_VOICES, amp, pan, fxBus, now);
        bell(voice, midi, now + delay, 4.5, 0.9, 0.02, true);
      }
    } else {
      // Two dull falling notes from the chord, ending off the root.
      const root = colour.subNote % 12;
      const all = tones(50, 64);
      let k = all.length - 1;
      while (k > 1 && all[k - 1] % 12 === root) k--;
      const upper = all[k] ?? 57;
      const lower = all[k - 1] ?? 54;
      const first = openVoice('result', RESULT_MAX_VOICES, ERROR_LEVEL, -0.1, fxBus, now);
      bell(first, upper, now, 1.6, 0.3, 0.03, false);
      const second = openVoice('result', RESULT_MAX_VOICES, ERROR_LEVEL * 0.9, 0.1, fxBus, now);
      const sigh = partial(second, null, mtof(lower), now + 0.24, env(2.2, 0.03, 0.42), 2.2);
      sigh.detune.setValueAtTime(0, now + 0.24);
      sigh.detune.linearRampToValueAtTime(-35, now + 1.4);
    }
  };

  let energyAim = energy;
  return {
    ctx,
    fadeTo(level, tau) {
      const now = ctx.currentTime;
      fade.gain.cancelScheduledValues(now);
      fade.gain.setTargetAtTime(level, now, tau);
    },
    setColour,
    setProgress(p) {
      // Curved, so most of the opening happens in the last third of the page.
      progressCtl.offset.setTargetAtTime(Math.pow(p, 1.5), ctx.currentTime, PROGRESS_TAU);
    },
    setEnergy(e) {
      energyCtl.offset.setTargetAtTime(e, ctx.currentTime, e > energyAim ? ENERGY_UP_TAU : ENERGY_DOWN_TAU);
      energyAim = e;
    },
    hover,
    click,
    whoosh,
    result,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Public API                                                                                  */
/* ------------------------------------------------------------------------------------------ */

type ContextClass = new (options?: AudioContextOptions) => AudioContext;

function contextClass(): ContextClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: ContextClass; webkitAudioContext?: ContextClass };
  const found = w.AudioContext ?? w.webkitAudioContext;
  if (!found) return null;
  // Older engines lack nodes the graph needs. Then the module stays silent instead of throwing.
  const proto = found.prototype as unknown as Record<string, unknown>;
  for (const need of ['createStereoPanner', 'createConstantSource', 'createConvolver', 'createPeriodicWave']) {
    if (typeof proto[need] !== 'function') return null;
  }
  return found;
}

/** True if a 0…1 control moved enough to be worth a new automation event (ends always count). */
function moved(next: number, sent: number): boolean {
  return next !== sent && (Math.abs(next - sent) >= 0.004 || next === 0 || next === 1);
}

/** With seven chapters the index is the colour. Otherwise first and last stay, the rest spread. */
function colourFor(index: number, total: number): Colour {
  const last = COLOURS.length - 1;
  const count = Math.max(1, Math.floor(num(total, COLOURS.length)));
  const i = clamp(Math.floor(num(index, 0)), 0, count - 1);
  if (count === COLOURS.length) return COLOURS[i];
  if (count === 1) return COLOURS[0];
  return COLOURS[clamp(Math.round((i * last) / (count - 1)), 0, last)];
}

export function createSound(options?: { volume?: number; storageKey?: string }): Sound {
  const volume = clamp(num(options?.volume, 1), 0, 2);
  const storageKey = options?.storageKey ?? 'sound';
  const Ctx = contextClass();

  const recall = (): boolean => {
    try {
      return window.localStorage.getItem(storageKey) === 'on';
    } catch {
      return false;
    }
  };
  const remember = (on: boolean): void => {
    try {
      window.localStorage.setItem(storageKey, on ? 'on' : 'off');
    } catch {
      /* private mode, blocked storage: the choice just is not remembered */
    }
  };

  /** The visitor's choice. After a reload it can be true before audio is allowed to start. */
  let wanted = Ctx ? recall() : false;
  let disposed = false;
  let broken = false;
  let graph: Graph | null = null;
  let colour = COLOURS[0];
  /** True while `colour` has not reached the graph yet. */
  let colourPending = false;
  let lastColourAt = -10;
  let colourTimer: ReturnType<typeof setTimeout> | undefined;
  let chapterKey = '';
  let progress = 0;
  let energy = 0;
  /** What the graph was last told. Pages call the setters every frame; most calls change nothing. */
  let progressSent = 0;
  let energySent = 0;
  let sleepTimer: ReturnType<typeof setTimeout> | undefined;

  const running = (): Graph | null => (graph && wanted && graph.ctx.state === 'running' ? graph : null);

  /** Builds the graph on first use, wakes the context and fades in. */
  const begin = async (tau: number): Promise<void> => {
    if (!Ctx || disposed || broken) return;
    if (!graph) {
      try {
        graph = buildGraph(new Ctx({ latencyHint: 'balanced' }), volume, colour, Math.pow(progress, 1.5), energy);
      } catch {
        broken = true;
        wanted = false;
        remember(false);
        return;
      }
      progressSent = progress;
      energySent = energy;
    }
    const g = graph;
    clearTimeout(sleepTimer);
    if (g.ctx.state !== 'running') {
      // Outside a user gesture the browser leaves this pending. Do not wait for it forever:
      // the fade below is scheduled on the context's own clock and plays once it does start.
      await Promise.race([
        g.ctx.resume().catch(() => undefined),
        new Promise<void>((done) => setTimeout(done, 1500)),
      ]);
    }
    if (disposed || !wanted) return;
    applyColour();
    g.fadeTo(1, tau);
  };

  /**
   * Applies the chapter's colour at most once per CHAPTER_MIN_GAP, so fast scrolling only
   * starts a new chord for the chapter the visitor stops on.
   */
  const applyColour = (): void => {
    const g = running();
    if (!g || !colourPending) return;
    const wait = CHAPTER_MIN_GAP - (g.ctx.currentTime - lastColourAt);
    if (wait > 0) {
      if (colourTimer === undefined) {
        colourTimer = setTimeout(() => {
          colourTimer = undefined;
          applyColour();
        }, wait * 1000 + 20);
      }
      return;
    }
    colourPending = false;
    lastColourAt = g.ctx.currentTime;
    g.setColour(colour);
  };

  const sleep = (tau: number, after: number): void => {
    const g = graph;
    if (!g) return;
    g.fadeTo(0, tau);
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(() => {
      if (!disposed && graph === g && (!wanted || isHidden())) void g.ctx.suspend().catch(() => undefined);
    }, after);
  };

  const isHidden = (): boolean => typeof document !== 'undefined' && document.hidden;

  // After a reload the remembered choice still needs a user gesture before audio may start.
  // These listeners stay for the object's lifetime and are no-ops once it runs.
  const onGesture = (): void => {
    if (!wanted || disposed || isHidden() || (graph && graph.ctx.state === 'running')) return;
    // `gestures` are activation-triggering events; also check userActivation where available,
    // since starting audio without activation logs a warning.
    const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (activation && !activation.isActive) return;
    void begin(FADE_IN_TAU);
  };
  const onVisibility = (): void => {
    if (!graph || disposed) return;
    if (isHidden()) sleep(0.06, 350);
    else if (wanted) void begin(0.3);
  };
  const gestures = ['mousedown', 'pointerup', 'touchend', 'keydown', 'click'] as const;
  if (Ctx) {
    for (const type of gestures) window.addEventListener(type, onGesture, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
  }

  const enable = async (): Promise<void> => {
    if (!Ctx || disposed || broken) return;
    wanted = true;
    remember(true);
    await begin(FADE_IN_TAU);
  };

  const disable = (): void => {
    if (!Ctx || disposed) return;
    wanted = false;
    remember(false);
    sleep(FADE_OUT_TAU, 1100);
  };

  return {
    get enabled() {
      return wanted;
    },
    enable,
    disable,
    async toggle() {
      if (wanted) disable();
      else await enable();
      return wanted;
    },
    setChapter(index, total) {
      const key = `${index}/${total}`;
      if (key === chapterKey) return;
      chapterKey = key;
      colour = colourFor(index, total);
      colourPending = true;
      // If the context is asleep, begin() applies it on waking.
      applyColour();
    },
    setProgress(p) {
      progress = clamp(num(p, 0), 0, 1);
      if (!graph || !moved(progress, progressSent)) return;
      progressSent = progress;
      graph.setProgress(progress);
    },
    setEnergy(e) {
      energy = clamp(num(e, 0), 0, 1);
      if (!graph || !moved(energy, energySent)) return;
      energySent = energy;
      graph.setEnergy(energy);
    },
    hover(kind = 'link', pan = 0) {
      const k = kind === 'figure' || kind === 'project' ? kind : 'link';
      running()?.hover(k, num(pan, 0));
    },
    click(pan = 0) {
      running()?.click(num(pan, 0));
    },
    whoosh(intensity = 0.6) {
      running()?.whoosh(num(intensity, 0.6));
    },
    result(kind) {
      if (kind === 'success' || kind === 'error') running()?.result(kind);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      wanted = false;
      clearTimeout(sleepTimer);
      clearTimeout(colourTimer);
      if (Ctx) {
        for (const type of gestures) window.removeEventListener(type, onGesture, { capture: true });
        document.removeEventListener('visibilitychange', onVisibility);
      }
      const g = graph;
      graph = null;
      if (g) {
        g.fadeTo(0, 0.03);
        setTimeout(() => void g.ctx.close().catch(() => undefined), 250);
      }
    },
  };
}

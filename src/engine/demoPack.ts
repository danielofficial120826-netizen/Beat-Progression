import type { PadConfig, PerformancePreset, SliceRegion } from '../types/studio';

const DEMO_BPM = 76; // Classic Worship Tempo (e.g. G major feel)
const BEAT_SEC = 60 / DEMO_BPM;
const BAR_SEC = BEAT_SEC * 4;

function midiToFreq(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/**
 * Render a synthesized stereo AudioBuffer for immediate live testing of the phase-locked engine.
 */
function makeBuffer(ctx: AudioContext, durationSec: number, render: (t: number, ch: 0 | 1) => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.round(durationSec * sr));
  const buf = ctx.createBuffer(2, len, sr);
  const left = buf.getChannelData(0);
  const right = buf.getChannelData(1);

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    left[i] = Math.max(-0.98, Math.min(0.98, render(t, 0)));
    right[i] = Math.max(-0.98, Math.min(0.98, render(t, 1)));
  }
  return buf;
}

function pseudoNoise(t: number): number {
  const x = Math.sin(t * 12989.123) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function synthKick(localT: number): number {
  if (localT < 0 || localT > 0.35) return 0;
  const freq = 48 + 115 * Math.exp(-localT * 24);
  return Math.sin(2 * Math.PI * freq * localT) * Math.exp(-localT * 10) * 0.85;
}

function synthTom(localT: number, baseFreq: number): number {
  if (localT < 0 || localT > 0.32) return 0;
  const f = baseFreq + 55 * Math.exp(-localT * 16);
  return Math.sin(2 * Math.PI * f * localT) * Math.exp(-localT * 9.5) * 0.5;
}

function synthSnare(localT: number): number {
  if (localT < 0 || localT > 0.24) return 0;
  const tone = Math.sin(2 * Math.PI * 190 * localT) * Math.exp(-localT * 22) * 0.28;
  const noise = pseudoNoise(localT * 100) * Math.exp(-localT * 17) * 0.36;
  return tone + noise;
}

function synthHat(localT: number, decay = 48, amp = 0.12): number {
  if (localT < 0 || localT > 0.12) return 0;
  return pseudoNoise(localT * 313) * Math.exp(-localT * decay) * amp;
}

function synthPadChord(t: number, notes: number[], ch: 0 | 1, shimmer = false): number {
  const detune = ch === 0 ? -0.0022 : 0.0022;
  let sum = 0;
  notes.forEach((m, idx) => {
    const f = midiToFreq(m) * (1 + detune * (idx % 2 === 0 ? 1 : -1));
    const w = 2 * Math.PI * f * t;
    const warm = Math.sin(w) + 0.28 * Math.sin(2 * w) + 0.08 * Math.sin(3 * w);
    const lfo = 0.88 + 0.12 * Math.sin(2 * Math.PI * (0.28 + idx * 0.05) * t + ch * 1.1);
    sum += warm * lfo * (shimmer ? 0.12 : 0.14);
  });
  return sum;
}

export interface DemoPackResult {
  preset: PerformancePreset;
  buffers: Record<string, AudioBuffer>;
}

/**
 * Generates a full 5x5 Remixlive-style Worship Demo Pack in G major at 76 BPM:
 * Rows: Intro, Verse, Chorus, Interlude, Outro
 * Cols: Beats (Red), Bass (Emerald), Strings/Pads (Blue), Interludes/Keys (Amber), FX/Outro (Purple)
 */
export function buildWorshipDemoPack(ctx: AudioContext): DemoPackResult {
  const twoBars = BAR_SEC * 2;
  const oneBar = BAR_SEC;
  const buffers: Record<string, AudioBuffer> = {};

  // ── DRUMS / BEATS ────────────────────────────────────────────────
  buffers['intro-beats'] = makeBuffer(ctx, oneBar, (t) => {
    const b = t % BEAT_SEC;
    const idx = Math.floor(t / BEAT_SEC);
    const tom = idx === 0 || idx === 2 ? synthTom(b, 92) : synthTom(b, 72);
    const hat = synthHat(t % (BEAT_SEC * 0.5), 55, 0.09);
    return tom * 0.68 + synthKick(b) * (idx === 0 || idx === 2 ? 0.72 : 0.2) + hat;
  });

  buffers['verse-beats'] = makeBuffer(ctx, oneBar, (t) => {
    const idx = Math.floor(t / BEAT_SEC);
    const b = t % BEAT_SEC;
    const half = t % (BEAT_SEC * 0.5);
    return (idx === 0 || idx === 2 ? synthKick(b) * 0.85 : 0) +
      (idx === 1 || idx === 3 ? synthSnare(b) * 0.55 : 0) +
      synthHat(half, 52, 0.1);
  });

  buffers['chorus-beats'] = makeBuffer(ctx, oneBar, (t) => {
    const idx = Math.floor(t / BEAT_SEC);
    const b = t % BEAT_SEC;
    const half = t % (BEAT_SEC * 0.5);
    const offKick = idx === 2 ? synthKick(b - BEAT_SEC * 0.5) * 0.7 : 0;
    return (idx === 0 || idx === 2 ? synthKick(b) * 0.95 : 0) +
      offKick +
      (idx === 1 || idx === 3 ? synthSnare(b) * 0.88 : 0) +
      synthHat(half, 30, 0.16);
  });

  buffers['interlude-beats'] = makeBuffer(ctx, oneBar, (t) => {
    const idx = Math.floor(t / BEAT_SEC);
    const b = t % BEAT_SEC;
    const roll = idx === 3 ? synthTom(b, 108) * 0.45 + synthTom(b - BEAT_SEC * 0.5, 84) * 0.5 : 0;
    return (idx === 0 ? synthKick(b) * 0.8 : 0) + (idx === 2 ? synthTom(b, 78) * 0.6 : 0) + roll + synthHat(t % (BEAT_SEC * 0.5), 42, 0.12);
  });

  buffers['outro-beats'] = makeBuffer(ctx, twoBars, (t) => {
    const fade = Math.max(0, 1 - t / twoBars);
    const b = t % BEAT_SEC;
    const idx = Math.floor(t / BEAT_SEC) % 4;
    return fade * (idx === 0 ? synthKick(b) * 0.7 : synthHat(b, 38, 0.1));
  });

  // ── BASS ─────────────────────────────────────────────────────────
  const makeBassLoop = (roots: number[], dur: number) =>
    makeBuffer(ctx, dur, (t) => {
      const seg = dur / roots.length;
      const idx = Math.min(roots.length - 1, Math.floor(t / seg));
      const localT = t - idx * seg;
      const f = midiToFreq(roots[idx]);
      const env = Math.min(1, localT / 0.025) * (0.65 + 0.35 * Math.exp(-localT * 1.4));
      return (Math.sin(2 * Math.PI * f * t) + 0.22 * Math.sin(4 * Math.PI * f * t)) * env * 0.42;
    });

  buffers['intro-bass'] = makeBassLoop([43], oneBar); // G2 drone
  buffers['verse-bass'] = makeBassLoop([43, 40], twoBars); // G2 -> E2
  buffers['chorus-bass'] = makeBassLoop([48, 43, 45, 38], twoBars); // C -> G -> A -> D
  buffers['interlude-bass'] = makeBassLoop([40, 48], twoBars); // E -> C
  buffers['outro-bass'] = makeBassLoop([43], twoBars);

  // ── STRINGS / PADS ───────────────────────────────────────────────
  buffers['intro-strings'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const env = Math.min(1, t / 0.12);
    return synthPadChord(t, [55, 62, 67, 71, 74], ch, true) * env; // Warm Gmaj lush pad
  });
  buffers['verse-strings'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const first = t < BAR_SEC;
    return synthPadChord(t, first ? [55, 62, 67, 71] : [52, 59, 64, 67], ch, false); // G -> Em
  });
  buffers['chorus-strings'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const idx = Math.min(3, Math.floor(t / (BAR_SEC * 0.5)));
    const chords = [
      [55, 60, 64, 67, 72], // C
      [55, 59, 62, 67, 71], // G
      [57, 60, 64, 67, 72], // Am7
      [50, 57, 62, 66, 69]  // D
    ];
    return synthPadChord(t, chords[idx], ch, true) * 1.15;
  });
  buffers['interlude-strings'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const first = t < BAR_SEC;
    return synthPadChord(t, first ? [52, 59, 62, 67, 74] : [55, 60, 64, 67, 74], ch, true); // Em7 -> Cadd9
  });
  buffers['outro-strings'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const fade = Math.max(0.05, 1 - (t / twoBars) * 0.85);
    return synthPadChord(t, [55, 62, 67, 71, 74], ch, true) * fade;
  });

  // ── INTERLUDES / KEYS ────────────────────────────────────────────
  const makeArp = (notes: number[], dur: number, stepBeats: number) =>
    makeBuffer(ctx, dur, (t, ch) => {
      const stepSec = BEAT_SEC * stepBeats;
      const idx = Math.floor(t / stepSec);
      const localT = t - idx * stepSec;
      const m = notes[idx % notes.length] + (ch === 1 && idx % 4 === 3 ? 12 : 0);
      const f = midiToFreq(m);
      const env = Math.min(1, localT / 0.01) * Math.exp(-localT * 4.2);
      return (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t)) * env * 0.28;
    });

  buffers['intro-interlude'] = makeArp([67, 71, 74, 79, 74, 71, 74, 78], twoBars, 0.5);
  buffers['verse-interlude'] = makeArp([74, 71, 67, 71], oneBar, 1);
  buffers['chorus-interlude'] = makeArp([72, 76, 79, 74, 79, 83, 76, 74], twoBars, 0.5);
  buffers['interlude-interlude'] = makeArp([79, 76, 74, 71, 72, 74, 76, 79], twoBars, 0.5);
  buffers['outro-interlude'] = makeBuffer(ctx, twoBars, (t) => {
    const notes = [79, 74, 71, 67];
    const seg = twoBars / notes.length;
    const i = Math.min(notes.length - 1, Math.floor(t / seg));
    const lt = t - i * seg;
    const f = midiToFreq(notes[i]);
    return Math.sin(2 * Math.PI * f * t) * Math.exp(-lt * 2.1) * 0.3;
  });

  // ── FX / CUES / RISERS ───────────────────────────────────────────
  buffers['intro-fx'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const p = t / twoBars;
    const sweep = Math.sin(2 * Math.PI * (220 + 660 * p * p) * t) * 0.09 * p;
    const air = pseudoNoise(t * (ch === 0 ? 191 : 211)) * Math.pow(p, 2.2) * 0.22;
    return sweep + air;
  });
  buffers['verse-fx'] = makeBuffer(ctx, oneBar, (t) => {
    const env = Math.exp(-t * 3.0);
    return Math.sin(2 * Math.PI * midiToFreq(79) * t) * env * 0.2;
  });
  buffers['chorus-fx'] = makeBuffer(ctx, oneBar, (t, ch) => {
    const env = Math.exp(-t * 2.4);
    const crash = pseudoNoise(t * (ch === 0 ? 509 : 571)) * env * 0.32;
    const sub = Math.sin(2 * Math.PI * 55 * Math.exp(-t * 2.5) * t) * Math.exp(-t * 3.5) * 0.5;
    return crash + sub;
  });
  buffers['interlude-fx'] = makeBuffer(ctx, oneBar, (t) => {
    const p = t / oneBar;
    return pseudoNoise(t * 283) * Math.pow(p, 1.8) * 0.28;
  });
  buffers['outro-fx'] = makeBuffer(ctx, twoBars, (t, ch) => {
    const fade = Math.exp(-t * 1.15);
    return (synthPadChord(t, [67, 74, 79, 86], ch, true) * 0.9 + pseudoNoise(t * 389) * 0.08) * fade;
  });

  // Build 5x5 Pad Matrix (with practical keyboard shortcuts for Rows 1-3!)
  const pads: PadConfig[] = [
    // INTRO
    { id: 'intro-beats', name: 'Intro Beat', sectionId: 'intro', sectionLabel: 'Intro', stem: 'beats', loop: true, volume: 0.85, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 14, keyShortcut: '1' },
    { id: 'intro-bass', name: 'G Drone Bass', sectionId: 'intro', sectionLabel: 'Intro', stem: 'bass', loop: true, volume: 0.72, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 28, keyShortcut: '2' },
    { id: 'intro-strings', name: 'Intro Strings', sectionId: 'intro', sectionLabel: 'Intro', stem: 'strings', loop: true, volume: 0.82, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 42, keyShortcut: '3' },
    { id: 'intro-interlude', name: 'Intro Arp Cue', sectionId: 'intro', sectionLabel: 'Intro', stem: 'interlude', loop: true, volume: 0.68, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 20, keyShortcut: '4' },
    { id: 'intro-fx', name: 'Build Swell', sectionId: 'intro', sectionLabel: 'Intro', stem: 'fx', loop: false, volume: 0.75, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 24, keyShortcut: '5' },

    // VERSE
    { id: 'verse-beats', name: 'Verse Groove', sectionId: 'verse', sectionLabel: 'Verse', stem: 'beats', loop: true, volume: 0.86, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 14, keyShortcut: 'Q' },
    { id: 'verse-bass', name: 'Verse Bass', sectionId: 'verse', sectionLabel: 'Verse', stem: 'bass', loop: true, volume: 0.78, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 24, keyShortcut: 'W' },
    { id: 'verse-strings', name: 'Warm Pad G–Em', sectionId: 'verse', sectionLabel: 'Verse', stem: 'strings', loop: true, volume: 0.78, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 40, keyShortcut: 'E' },
    { id: 'verse-interlude', name: 'Soft Keys', sectionId: 'verse', sectionLabel: 'Verse', stem: 'interlude', loop: true, volume: 0.65, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 20, keyShortcut: 'R' },
    { id: 'verse-fx', name: 'Bell Cue G', sectionId: 'verse', sectionLabel: 'Verse', stem: 'fx', loop: false, volume: 0.65, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 18, keyShortcut: 'T' },

    // CHORUS
    { id: 'chorus-beats', name: 'Chorus Drive', sectionId: 'chorus', sectionLabel: 'Chorus', stem: 'beats', loop: true, volume: 0.94, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 14, keyShortcut: 'A' },
    { id: 'chorus-bass', name: 'Chorus Bass', sectionId: 'chorus', sectionLabel: 'Chorus', stem: 'bass', loop: true, volume: 0.86, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 24, keyShortcut: 'S' },
    { id: 'chorus-strings', name: 'Big Strings', sectionId: 'chorus', sectionLabel: 'Chorus', stem: 'strings', loop: true, volume: 0.86, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 40, keyShortcut: 'D' },
    { id: 'chorus-interlude', name: 'Bright Arp', sectionId: 'chorus', sectionLabel: 'Chorus', stem: 'interlude', loop: true, volume: 0.74, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 20, keyShortcut: 'F' },
    { id: 'chorus-fx', name: 'Crash + Sub', sectionId: 'chorus', sectionLabel: 'Chorus', stem: 'fx', loop: false, volume: 0.8, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 20, keyShortcut: 'G' },

    // INTERLUDE
    { id: 'interlude-beats', name: 'Tom Fill Loop', sectionId: 'interlude', sectionLabel: 'Interlude', stem: 'beats', loop: true, volume: 0.84, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 14, keyShortcut: 'Z' },
    { id: 'interlude-bass', name: 'Em–C Bass', sectionId: 'interlude', sectionLabel: 'Interlude', stem: 'bass', loop: true, volume: 0.76, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 24, keyShortcut: 'X' },
    { id: 'interlude-strings', name: 'Float Pad', sectionId: 'interlude', sectionLabel: 'Interlude', stem: 'strings', loop: true, volume: 0.82, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 42, keyShortcut: 'C' },
    { id: 'interlude-interlude', name: 'Interlude 1', sectionId: 'interlude', sectionLabel: 'Interlude', stem: 'interlude', loop: true, volume: 0.82, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 22, keyShortcut: 'V' },
    { id: 'interlude-fx', name: 'Riser 1 Bar', sectionId: 'interlude', sectionLabel: 'Interlude', stem: 'fx', loop: false, volume: 0.75, muted: false, solo: false, startSec: 0, endSec: oneBar, crossfadeMs: 20, keyShortcut: 'B' },

    // OUTRO
    { id: 'outro-beats', name: 'Outro Decay', sectionId: 'outro', sectionLabel: 'Outro', stem: 'beats', loop: false, volume: 0.78, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 24 },
    { id: 'outro-bass', name: 'Final G Sub', sectionId: 'outro', sectionLabel: 'Outro', stem: 'bass', loop: true, volume: 0.72, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 40 },
    { id: 'outro-strings', name: 'Ending Pad', sectionId: 'outro', sectionLabel: 'Outro', stem: 'strings', loop: false, volume: 0.84, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 45 },
    { id: 'outro-interlude', name: 'Music Resolve', sectionId: 'outro', sectionLabel: 'Outro', stem: 'interlude', loop: false, volume: 0.75, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 30 },
    { id: 'outro-fx', name: 'Shimmer Tail', sectionId: 'outro', sectionLabel: 'Outro', stem: 'fx', loop: false, volume: 0.8, muted: false, solo: false, startSec: 0, endSec: twoBars, crossfadeMs: 35 }
  ];

  const regions: SliceRegion[] = [
    { id: 'r1', label: 'Intro Beat', sectionId: 'intro', stem: 'beats', startSec: 0, endSec: oneBar, loop: true, color: '#ef4444' },
    { id: 'r2', label: 'Intro Strings', sectionId: 'intro', stem: 'strings', startSec: oneBar, endSec: oneBar * 3, loop: true, color: '#3b82f6' },
    { id: 'r3', label: 'Verse Loop', sectionId: 'verse', stem: 'strings', startSec: oneBar * 3, endSec: oneBar * 5, loop: true, color: '#10b981' },
    { id: 'r4', label: 'Chorus Loop', sectionId: 'chorus', stem: 'beats', startSec: oneBar * 5, endSec: oneBar * 7, loop: true, color: '#f59e0b' },
    { id: 'r5', label: 'Interlude 1', sectionId: 'interlude', stem: 'interlude', startSec: oneBar * 7, endSec: oneBar * 9, loop: true, color: '#eab308' },
    { id: 'r6', label: 'Outro', sectionId: 'outro', stem: 'fx', startSec: oneBar * 9, endSec: oneBar * 11, loop: false, color: '#a855f7' }
  ];

  const waveformPeaks = Array.from({ length: 180 }, (_, i) => {
    const p = i / 180;
    const shape = p < 0.2 ? 0.35 + p : p < 0.45 ? 0.55 : p < 0.72 ? 0.92 : p < 0.86 ? 0.68 : Math.max(0.12, (1 - p) * 2.5);
    return Number((shape * (0.65 + 0.35 * Math.abs(Math.sin(i * 0.72)))).toFixed(3));
  });

  const preset: PerformancePreset = {
    id: 'demo-worship-g-76',
    name: 'Worship Starter Pack (G · 76 BPM)',
    bpm: DEMO_BPM,
    key: 'G',
    transpose: 0,
    timeSignature: [4, 4],
    isDemo: true,
    separationMode: 'eq-fallback',
    durationSec: oneBar * 11,
    waveformPeaks,
    pads,
    regions,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  return { preset, buffers };
}

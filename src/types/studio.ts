export type StemType = 'beats' | 'bass' | 'strings' | 'interlude' | 'fx';

export type SectionId = 'intro' | 'verse' | 'chorus' | 'interlude' | 'outro';

export type QuantizeMode = 'off' | 'quarter' | 'bar1' | 'bar2' | 'bar4';

export type StopBehavior = 'quantized' | 'instant';

export type PadPlayState = 'stopped' | 'queued-start' | 'playing' | 'queued-stop';

export type SeparationMode = 'eq-fallback' | 'demucs-api';

export interface StemColumnMeta {
  id: StemType;
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  borderClass: string;
  glowColor: string;
}

export interface SectionRowMeta {
  id: SectionId;
  label: string;
  rowAccent: string;
}

export interface PadConfig {
  id: string;
  name: string;
  sectionId: SectionId;
  sectionLabel: string;
  stem: StemType;
  loop: boolean;
  volume: number; // 0..1
  muted: boolean;
  solo: boolean;
  startSec: number;
  endSec: number;
  crossfadeMs: number; // micro-crossfade to avoid clicks on loop wrap
  keyShortcut?: string;
  midiNote?: number;
  eqBand?: 'full' | 'low' | 'mid' | 'high' | 'bass-cut';
  sourceStemKey?: 'drums' | 'bass' | 'strings' | 'other' | 'vocals' | 'mix';
  isEmpty?: boolean;
}

export interface PadRuntimeState {
  playState: PadPlayState;
  progress: number; // 0..1 loop progress
  activeVolume: number;
}

export interface SliceRegion {
  id: string;
  label: string;
  sectionId: SectionId;
  stem: StemType;
  startSec: number;
  endSec: number;
  loop: boolean;
  color: string;
}

export interface PerformancePreset {
  id: string;
  name: string;
  bpm: number;
  key: string;
  transpose: number;
  timeSignature: [number, number]; // e.g. [4, 4]
  isDemo?: boolean;
  separationMode: SeparationMode;
  durationSec: number;
  waveformPeaks: number[];
  pads: PadConfig[];
  regions: SliceRegion[];
  /** Raw uploaded audio blob saved in IndexedDB (for instant stage switching) */
  audioBlob?: Blob;
  /** Optional separated stem blobs returned by Demucs/Spleeter backend */
  stemBlobs?: Partial<Record<'drums' | 'bass' | 'strings' | 'other' | 'vocals', Blob>>;
  createdAt: number;
  updatedAt: number;
}

export interface StemSeparationResult {
  mode: SeparationMode;
  message: string;
  stemBuffers: Partial<Record<'drums' | 'bass' | 'strings' | 'other' | 'vocals' | 'mix', AudioBuffer>>;
  stemBlobs?: Partial<Record<'drums' | 'bass' | 'strings' | 'other' | 'vocals', Blob>>;
}

export interface AppSettings {
  demucsEndpoint: string;
  demucsApiKey: string;
  stopBehavior: StopBehavior;
  stageMode: boolean;
  defaultQuantize: QuantizeMode;
}

export const STEM_COLUMNS: StemColumnMeta[] = [
  {
    id: 'beats',
    label: 'Beats / Drums',
    shortLabel: 'BEATS',
    color: '#ef4444',
    bgClass: 'bg-red-500/15',
    borderClass: 'border-red-500/60',
    glowColor: 'rgba(239, 68, 68, 0.55)'
  },
  {
    id: 'bass',
    label: 'Bass',
    shortLabel: 'BASS',
    color: '#10b981',
    bgClass: 'bg-emerald-500/15',
    borderClass: 'border-emerald-500/60',
    glowColor: 'rgba(16, 185, 129, 0.55)'
  },
  {
    id: 'strings',
    label: 'Strings / Pads',
    shortLabel: 'STRINGS',
    color: '#3b82f6',
    bgClass: 'bg-blue-500/15',
    borderClass: 'border-blue-500/60',
    glowColor: 'rgba(59, 130, 246, 0.55)'
  },
  {
    id: 'interlude',
    label: 'Interludes / Keys',
    shortLabel: 'INTERLUDE',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/15',
    borderClass: 'border-amber-500/60',
    glowColor: 'rgba(245, 158, 11, 0.55)'
  },
  {
    id: 'fx',
    label: 'FX / Outro',
    shortLabel: 'FX / OUTRO',
    color: '#a855f7',
    bgClass: 'bg-purple-500/15',
    borderClass: 'border-purple-500/60',
    glowColor: 'rgba(168, 85, 247, 0.55)'
  }
];

export const SECTION_ROWS: SectionRowMeta[] = [
  { id: 'intro', label: 'Intro', rowAccent: '#38bdf8' },
  { id: 'verse', label: 'Verse', rowAccent: '#22c55e' },
  { id: 'chorus', label: 'Chorus', rowAccent: '#f59e0b' },
  { id: 'interlude', label: 'Interlude', rowAccent: '#eab308' },
  { id: 'outro', label: 'Outro', rowAccent: '#a855f7' }
];

export const KEY_OPTIONS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

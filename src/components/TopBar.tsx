import {
  Activity,
  FolderOpen,
  Layers,
  Menu,
  Minus,
  Moon,
  Music,
  OctagonX,
  Plus,
  Settings,
  Sun,
  Upload,
  VolumeX
} from 'lucide-react';
import { KEY_OPTIONS, type QuantizeMode } from '../types/studio';

interface TopBarProps {
  presetName: string;
  bpm: number;
  beatInBar: number;
  barNumber: number;
  clockRunning: boolean;
  quantize: QuantizeMode;
  songKey: string;
  transpose: number;
  stageMode: boolean;
  view: 'grid' | 'slicer';
  wakeLockActive: boolean;
  midiConnected: boolean;
  clickEnabled: boolean;
  onToggleSidebar: () => void;
  onChangeView: (view: 'grid' | 'slicer') => void;
  onBpmChange: (bpm: number) => void;
  onTapTempo: () => void;
  onQuantizeChange: (q: QuantizeMode) => void;
  onTransposeChange: (st: number) => void;
  onToggleStageMode: () => void;
  onToggleClick: () => void;
  onConnectMidi: () => void;
  onOpenSettings: () => void;
  onFadeOut: () => void;
  onPanicStop: () => void;
}

const QUANTIZE_OPTIONS: { id: QuantizeMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'quarter', label: '1/4' },
  { id: 'bar1', label: '1 Bar' },
  { id: 'bar2', label: '2 Bars' },
  { id: 'bar4', label: '4 Bars' }
];

export function TopBar(props: TopBarProps) {
  const keyIdx = Math.max(0, KEY_OPTIONS.indexOf(props.songKey));
  const activeKey = KEY_OPTIONS[((keyIdx + props.transpose) % 12 + 12) % 12];

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stage-border bg-stage-surface px-3 py-2 shrink-0 z-20">
      {/* Left: Brand & Setlist */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={props.onToggleSidebar}
          className="h-9 w-9 grid place-items-center rounded-lg border border-stage-border bg-stage-panel hover:border-cyan-400 transition"
          title="Open Performance Setlist"
          aria-label="Open Performance Setlist"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-blue-500 via-cyan-400 to-purple-500 grid place-items-center shrink-0">
            <Layers className="w-4 h-4 text-slate-950 stroke-[2.5]" />
          </div>
          <div className="leading-tight min-w-0 hidden sm:block">
            <div className="text-sm font-black tracking-tight text-white">LiveStem Pad</div>
            <div className="text-[11px] text-stage-muted truncate max-w-[190px]">{props.presetName}</div>
          </div>
        </div>

        {/* View Tabs */}
        <div className="flex items-center rounded-lg border border-stage-border bg-stage-bg p-0.5 ml-1">
          <button
            onClick={() => props.onChangeView('grid')}
            className={`px-2.5 py-1 text-xs font-bold rounded-md transition flex items-center gap-1 ${
              props.view === 'grid' ? 'bg-cyan-500 text-slate-950' : 'text-stage-muted hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Pads</span>
          </button>
          <button
            onClick={() => props.onChangeView('slicer')}
            className={`px-2.5 py-1 text-xs font-bold rounded-md transition flex items-center gap-1 ${
              props.view === 'slicer' ? 'bg-cyan-500 text-slate-950' : 'text-stage-muted hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Upload &amp; Slice</span>
          </button>
        </div>
      </div>

      {/* Center: Master Clock, Beat Dots, Tap Tempo, Quantize, Transpose */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Beat Phase Indicator */}
        <div className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-stage-border bg-stage-bg" title={`Bar ${props.barNumber}`}>
          {[1, 2, 3, 4].map((b) => {
            const lit = props.clockRunning && props.beatInBar === b;
            return (
              <span
                key={b}
                className={`h-2.5 w-2.5 rounded-full transition-all ${
                  lit
                    ? b === 1
                      ? 'bg-cyan-400 shadow-[0_0_10px_#22d3ee] scale-110'
                      : 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                    : 'bg-slate-700'
                }`}
              />
            );
          })}
          <span className="ml-1 font-mono text-[11px] font-bold text-slate-300 w-9 text-right">
            B{props.barNumber}
          </span>
        </div>

        {/* BPM +/- & Tap */}
        <div className="flex items-center rounded-lg border border-stage-border bg-stage-panel px-1 py-0.5">
          <button
            onClick={() => props.onBpmChange(props.bpm - 1)}
            className="h-7 w-7 grid place-items-center rounded hover:bg-white/10"
            aria-label="Decrease BPM"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-xs font-extrabold px-1.5 min-w-[60px] text-center">
            {props.bpm} <span className="text-[10px] font-medium text-stage-muted">BPM</span>
          </span>
          <button
            onClick={() => props.onBpmChange(props.bpm + 1)}
            className="h-7 w-7 grid place-items-center rounded hover:bg-white/10"
            aria-label="Increase BPM"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          onClick={props.onTapTempo}
          className="h-9 px-2.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 text-xs font-extrabold hover:bg-cyan-500/25 active:scale-95 transition"
        >
          TAP
        </button>

        {/* Quantize */}
        <select
          value={props.quantize}
          onChange={(e) => props.onQuantizeChange(e.target.value as QuantizeMode)}
          className="h-9 px-2 rounded-lg border border-stage-border bg-stage-panel text-xs font-bold cursor-pointer focus:outline-none focus:border-cyan-400"
          title="Master Quantization Grid"
          aria-label="Quantization"
        >
          {QUANTIZE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              Q: {opt.label}
            </option>
          ))}
        </select>

        {/* Key / Transpose */}
        <div className="flex items-center rounded-lg border border-stage-border bg-stage-panel px-1 py-0.5">
          <button
            onClick={() => props.onTransposeChange(props.transpose - 1)}
            className="h-7 w-6 grid place-items-center rounded hover:bg-white/10 text-xs font-bold"
            aria-label="Transpose down"
          >
            −
          </button>
          <span className="font-mono text-xs font-bold px-1.5 min-w-[54px] text-center text-amber-300">
            {activeKey}
            {props.transpose !== 0 ? ` (${props.transpose > 0 ? '+' : ''}${props.transpose})` : ''}
          </span>
          <button
            onClick={() => props.onTransposeChange(props.transpose + 1)}
            className="h-7 w-6 grid place-items-center rounded hover:bg-white/10 text-xs font-bold"
            aria-label="Transpose up"
          >
            +
          </button>
        </div>
      </div>

      {/* Right: Click, MIDI, Stage Mode, Fade Out, Panic Stop, Settings */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={props.onToggleClick}
          className={`h-9 px-2 rounded-lg border text-xs font-bold transition hidden xl:flex items-center gap-1 ${
            props.clickEnabled
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-stage-border bg-stage-panel text-stage-muted hover:text-white'
          }`}
          title="Toggle Metronome Click"
        >
          <Activity className="w-3.5 h-3.5" />
          Click
        </button>

        <button
          onClick={props.onConnectMidi}
          className={`h-9 px-2.5 rounded-lg border text-xs font-bold transition hidden lg:flex items-center gap-1 ${
            props.midiConnected
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-stage-border bg-stage-panel text-stage-muted hover:text-white'
          }`}
          title="Connect USB/MIDI controller"
        >
          <FolderOpen className="w-3.5 h-3.5 hidden" />
          {props.midiConnected ? 'MIDI ON' : 'MIDI'}
        </button>

        <button
          onClick={props.onToggleStageMode}
          className={`h-9 w-9 grid place-items-center rounded-lg border transition ${
            props.stageMode
              ? 'border-amber-400/70 bg-amber-500/15 text-amber-300'
              : 'border-stage-border bg-stage-panel text-stage-muted'
          }`}
          title={props.wakeLockActive ? 'High-Contrast Stage Mode (Screen Wake Lock ON)' : 'Toggle Stage Mode'}
          aria-label="Toggle Stage Mode"
        >
          {props.stageMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          onClick={props.onFadeOut}
          className="h-9 px-2.5 rounded-lg border border-purple-500/60 bg-purple-500/15 text-purple-200 text-xs font-extrabold hover:bg-purple-500/25 active:scale-95 transition flex items-center gap-1"
          title="Smooth 2.2s Fade Out"
        >
          <VolumeX className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Fade</span>
        </button>

        <button
          onClick={props.onPanicStop}
          className="h-9 px-2.5 rounded-lg border border-red-500 bg-red-600/90 hover:bg-red-500 text-white text-xs font-black active:scale-95 transition flex items-center gap-1 shadow-[0_0_12px_rgba(239,68,68,0.45)]"
          title="Panic Stop All Pads Immediately (Esc)"
        >
          <OctagonX className="w-3.5 h-3.5" />
          <span>STOP</span>
        </button>

        <button
          onClick={props.onOpenSettings}
          className="h-9 w-9 grid place-items-center rounded-lg border border-stage-border bg-stage-panel hover:border-cyan-400 transition"
          title="Settings &amp; Demucs Backend"
          aria-label="Open Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}

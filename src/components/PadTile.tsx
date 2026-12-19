import { Repeat, VolumeX, Zap } from 'lucide-react';
import type { PadConfig, PadRuntimeState, StemColumnMeta } from '../types/studio';

interface PadTileProps {
  pad: PadConfig;
  meta: StemColumnMeta;
  runtime: PadRuntimeState;
  stageMode: boolean;
  isLearningMidi: boolean;
  onTrigger: (padId: string) => void;
  onUpdate: (pad: PadConfig) => void;
}

const RING_RADIUS = 17;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function PadTile({
  pad,
  meta,
  runtime,
  stageMode,
  isLearningMidi,
  onTrigger,
  onUpdate
}: PadTileProps) {
  const { playState, progress } = runtime;
  const isPlaying = playState === 'playing';
  const isQueuedStart = playState === 'queued-start';
  const isQueuedStop = playState === 'queued-stop';
  const isActive = isPlaying || isQueuedStop;

  const dashOffset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, progress)));

  if (pad.isEmpty) {
    return (
      <div className="rounded-xl border border-dashed border-stage-border/60 bg-stage-bg/40 min-h-[116px] flex items-center justify-center text-[11px] text-slate-600 font-semibold">
        Empty
      </div>
    );
  }

  return (
    <div
      className={`stage-card relative flex flex-col justify-between rounded-xl border p-2 min-h-[116px] sm:min-h-[126px] transition-all pad-touch-surface ${
        stageMode ? 'bg-[#090d16]' : 'bg-stage-panel'
      } ${isLearningMidi ? 'ring-2 ring-cyan-300 ring-offset-2 ring-offset-black' : ''}`}
      style={{
        borderColor: isQueuedStart
          ? '#ffffff'
          : isQueuedStop
          ? '#fbbf24'
          : isPlaying
          ? meta.color
          : `${meta.color}55`,
        boxShadow: isPlaying
          ? `0 0 22px ${meta.glowColor}, inset 0 0 22px ${meta.color}28`
          : isQueuedStart
          ? `0 0 18px rgba(255,255,255,0.45)`
          : 'none'
      }}
    >
      {/* Main Tap Launch Zone (Large touch target) */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          onTrigger(pad.id);
        }}
        className="w-full flex-1 flex items-center justify-between gap-2 text-left rounded-lg active:scale-[0.97] transition-transform focus:outline-none"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: meta.color }}
            />
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 truncate">
              {pad.sectionLabel}
            </span>
          </div>
          <div className="text-sm sm:text-[15px] font-black text-white leading-tight mt-0.5 truncate">
            {pad.name}
          </div>
          <div className="flex items-center gap-1 mt-1">
            {pad.keyShortcut && (
              <span className="font-mono text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                {pad.keyShortcut}
              </span>
            )}
            {pad.midiNote !== undefined && (
              <span className="font-mono text-[9px] font-bold px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-200">
                M{pad.midiNote}
              </span>
            )}
            {isQueuedStart && (
              <span className="text-[9.5px] font-black text-white animate-pulse">SYNC…</span>
            )}
            {isQueuedStop && (
              <span className="text-[9.5px] font-black text-amber-300 animate-pulse">STOP…</span>
            )}
          </div>
        </div>

        {/* Circular SVG Loop Progress Ring */}
        <div className={`relative w-10 h-10 shrink-0 grid place-items-center ${isQueuedStart ? 'pad-queued-ring' : ''}`}>
          <svg viewBox="0 0 42 42" className="w-10 h-10 -rotate-90">
            <circle
              cx="21"
              cy="21"
              r={RING_RADIUS}
              fill={isActive ? `${meta.color}22` : 'rgba(255,255,255,0.04)'}
              stroke={isQueuedStart ? '#ffffff' : 'rgba(255,255,255,0.16)'}
              strokeWidth={isQueuedStart ? '3.2' : '2.8'}
              strokeDasharray={isQueuedStart ? '5 4' : undefined}
            />
            {isActive && (
              <circle
                cx="21"
                cy="21"
                r={RING_RADIUS}
                fill="none"
                stroke={isQueuedStop ? '#fbbf24' : meta.color}
                strokeWidth="3.6"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
              />
            )}
          </svg>
          <span
            className="absolute h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor: isQueuedStart ? '#ffffff' : isActive ? meta.color : 'rgba(255,255,255,0.22)'
            }}
          />
        </div>
      </button>

      {/* Bottom Mini Controls: Volume, Mute, Solo, Loop/One-Shot */}
      <div className="flex items-center gap-1.5 pt-2 mt-1 border-t border-white/10">
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={pad.volume}
          onChange={(e) => onUpdate({ ...pad, volume: parseFloat(e.target.value) })}
          className="pad-slider flex-1 min-w-0"
          aria-label={`${pad.name} volume`}
        />
        <button
          type="button"
          onClick={() => onUpdate({ ...pad, muted: !pad.muted })}
          className={`h-6 w-6 grid place-items-center rounded text-[10px] font-black transition ${
            pad.muted ? 'bg-red-500 text-white' : 'bg-white/10 text-slate-300 hover:bg-white/20'
          }`}
          title="Mute pad"
        >
          {pad.muted ? <VolumeX className="w-3 h-3" /> : 'M'}
        </button>
        <button
          type="button"
          onClick={() => onUpdate({ ...pad, solo: !pad.solo })}
          className={`h-6 w-6 grid place-items-center rounded text-[10px] font-black transition ${
            pad.solo ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300 hover:bg-white/20'
          }`}
          title="Solo pad"
        >
          S
        </button>
        <button
          type="button"
          onClick={() => onUpdate({ ...pad, loop: !pad.loop })}
          className={`h-6 w-6 grid place-items-center rounded transition ${
            pad.loop
              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/50'
              : 'bg-purple-500/25 text-purple-200 border border-purple-400/50'
          }`}
          title={pad.loop ? 'Loop Mode (click for One-Shot)' : 'One-Shot Mode (click for Loop)'}
        >
          {pad.loop ? <Repeat className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );
}

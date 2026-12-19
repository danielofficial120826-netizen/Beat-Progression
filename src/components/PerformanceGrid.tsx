import { Play } from 'lucide-react';
import {
  SECTION_ROWS,
  STEM_COLUMNS,
  type PadConfig,
  type PadRuntimeState,
  type SectionId
} from '../types/studio';
import { PadTile } from './PadTile';

interface PerformanceGridProps {
  pads: PadConfig[];
  runtimePads: Record<string, PadRuntimeState>;
  stageMode: boolean;
  learningPadId: string | null;
  onTriggerPad: (padId: string) => void;
  onLaunchScene: (sectionId: SectionId) => void;
  onUpdatePad: (pad: PadConfig) => void;
  onCancelMidiLearn: () => void;
}

const DEFAULT_RUNTIME: PadRuntimeState = {
  playState: 'stopped',
  progress: 0,
  activeVolume: 0.8
};

export function PerformanceGrid({
  pads,
  runtimePads,
  stageMode,
  learningPadId,
  onTriggerPad,
  onLaunchScene,
  onUpdatePad,
  onCancelMidiLearn
}: PerformanceGridProps) {
  return (
    <main className="flex-1 min-h-0 overflow-auto p-2 sm:p-3 pad-touch-surface">
      {learningPadId && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-cyan-400 bg-cyan-500/20 px-3 py-2 text-xs font-bold text-cyan-100">
          <span>MIDI Learn active — press any note on your MIDI controller to bind it to the highlighted pad.</span>
          <button
            onClick={onCancelMidiLearn}
            className="px-2.5 py-1 rounded-lg bg-cyan-400 text-slate-950 font-black"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="min-w-[780px] flex flex-col gap-2">
        {/* Column Headers = Instrument Stems */}
        <div className="grid grid-cols-[118px_repeat(5,minmax(0,1fr))] gap-2 px-0.5 sticky top-0 z-10 bg-stage-bg/95 backdrop-blur py-1">
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-500 self-end pb-1">
            Scene Launch
          </div>
          {STEM_COLUMNS.map((col) => (
            <div
              key={col.id}
              className="flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-black tracking-wider uppercase"
              style={{
                borderColor: `${col.color}66`,
                backgroundColor: `${col.color}18`,
                color: '#f8fafc'
              }}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: col.color }} />
              {col.shortLabel}
            </div>
          ))}
        </div>

        {/* Rows = Song Sections (Intro, Verse, Chorus, Interlude, Outro) */}
        {SECTION_ROWS.map((row) => {
          const rowPads = pads.filter((p) => p.sectionId === row.id);
          const anyPlaying = rowPads.some(
            (p) => runtimePads[p.id]?.playState === 'playing' || runtimePads[p.id]?.playState === 'queued-stop'
          );

          return (
            <div
              key={row.id}
              className="grid grid-cols-[118px_repeat(5,minmax(0,1fr))] gap-2 items-stretch"
            >
              {/* Row Scene Launch Button */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onLaunchScene(row.id);
                }}
                className={`rounded-xl border px-2.5 py-3 flex flex-col items-center justify-center gap-1.5 font-black transition active:scale-95 ${
                  anyPlaying ? 'text-white' : 'text-slate-200 hover:text-white'
                }`}
                style={{
                  borderColor: anyPlaying ? row.rowAccent : `${row.rowAccent}55`,
                  backgroundColor: anyPlaying ? `${row.rowAccent}30` : `${row.rowAccent}12`,
                  boxShadow: anyPlaying ? `0 0 18px ${row.rowAccent}55` : 'none'
                }}
                title={`Launch entire ${row.label} section in sync`}
              >
                <div
                  className="h-8 w-8 rounded-full grid place-items-center"
                  style={{ backgroundColor: anyPlaying ? row.rowAccent : `${row.rowAccent}35` }}
                >
                  <Play className={`w-4 h-4 fill-current ${anyPlaying ? 'text-slate-950' : 'text-white'}`} />
                </div>
                <span className="text-xs uppercase tracking-wider">{row.label}</span>
              </button>

              {/* 5 Stem Pads */}
              {STEM_COLUMNS.map((col) => {
                const pad = rowPads.find((p) => p.stem === col.id);
                if (!pad) {
                  return (
                    <div
                      key={col.id}
                      className="rounded-xl border border-dashed border-stage-border/50 bg-stage-bg/30 min-h-[116px]"
                    />
                  );
                }
                return (
                  <PadTile
                    key={pad.id}
                    pad={pad}
                    meta={col}
                    runtime={runtimePads[pad.id] || DEFAULT_RUNTIME}
                    stageMode={stageMode}
                    isLearningMidi={learningPadId === pad.id}
                    onTrigger={onTriggerPad}
                    onUpdate={onUpdatePad}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </main>
  );
}

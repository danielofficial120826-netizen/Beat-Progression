import { Trash2, Upload, X, Sparkles, Disc3 } from 'lucide-react';
import type { PerformancePreset } from '../types/studio';

interface PresetSidebarProps {
  open: boolean;
  presets: PerformancePreset[];
  activePresetId: string;
  onClose: () => void;
  onSelectPreset: (preset: PerformancePreset) => void;
  onDeletePreset: (id: string) => void;
  onGoToUpload: () => void;
}

export function PresetSidebar({
  open,
  presets,
  activePresetId,
  onClose,
  onSelectPreset,
  onDeletePreset,
  onGoToUpload
}: PresetSidebarProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <aside
        className="w-[340px] max-w-[90vw] h-full bg-stage-surface border-r border-stage-border flex flex-col p-4 gap-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-white">Live Setlist</h2>
            <p className="text-[11px] text-stage-muted">Saved locally in IndexedDB</p>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 grid place-items-center rounded-lg border border-stage-border bg-stage-panel hover:border-cyan-400"
            aria-label="Close setlist"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={() => {
            onGoToUpload();
            onClose();
          }}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 hover:brightness-110 transition"
        >
          <Upload className="w-4 h-4" />
          Upload Song &amp; Slice Sections
        </button>

        <div className="flex-1 overflow-y-auto flex flex-col gap-2 pr-1">
          {presets.map((p) => {
            const active = p.id === activePresetId;
            return (
              <div
                key={p.id}
                onClick={() => {
                  onSelectPreset(p);
                  onClose();
                }}
                className={`group rounded-xl border p-3 cursor-pointer flex items-center justify-between gap-2 transition ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                    : 'border-stage-border bg-stage-panel hover:border-slate-500'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {p.isDemo ? (
                      <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    ) : (
                      <Disc3 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    )}
                    <span className="text-sm font-bold text-white truncate">{p.name}</span>
                  </div>
                  <div className="text-[11px] font-mono text-stage-muted mt-0.5">
                    {p.bpm} BPM · Key {p.key} · {p.separationMode === 'demucs-api' ? 'AI Stems' : 'EQ Split'}
                  </div>
                </div>
                {!p.isDemo && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePreset(p.id);
                    }}
                    className="h-8 w-8 grid place-items-center rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/15 transition shrink-0"
                    title="Delete preset"
                    aria-label="Delete preset"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

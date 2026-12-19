import { useState } from 'react';
import { CheckCircle2, Keyboard, Radio, Server, X } from 'lucide-react';
import { pingStemBackend } from '../engine/stemSeparator';
import type { AppSettings, PadConfig } from '../types/studio';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  pads: PadConfig[];
  midiSupported: boolean;
  midiConnected: boolean;
  midiDeviceName: string;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => void;
  onStartMidiLearn: (padId: string) => void;
  onConnectMidi: () => void;
}

export function SettingsModal({
  open,
  settings,
  pads,
  midiSupported,
  midiConnected,
  midiDeviceName,
  onClose,
  onSaveSettings,
  onStartMidiLearn,
  onConnectMidi
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [healthStatus, setHealthStatus] = useState<'idle' | 'ok' | 'fail'>('idle');

  if (!open) return null;

  const checkServer = async () => {
    const ok = await pingStemBackend(draft.demucsEndpoint);
    setHealthStatus(ok ? 'ok' : 'fail');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-stage-border bg-stage-surface p-5 flex flex-col gap-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-white">Studio &amp; Stem Separation Settings</h2>
          <button
            onClick={onClose}
            className="h-8 w-8 grid place-items-center rounded-lg border border-stage-border bg-stage-panel hover:border-cyan-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Demucs / Spleeter Backend API */}
        <section className="flex flex-col gap-2 rounded-xl border border-stage-border bg-stage-panel p-3.5">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
            <Server className="w-4 h-4" />
            Demucs / Spleeter API Endpoint (Optional)
          </div>
          <p className="text-[11px] text-stage-muted leading-relaxed">
            Leave blank to use the built-in offline Web Audio EQ band-splitter. To get studio-grade AI stems (Drums, Bass, Strings, Keys, Vocals), run the included <code className="text-slate-200">backend-demucs/server.py</code> and enter its URL below.
          </p>
          <div className="flex gap-2">
            <input
              type="url"
              value={draft.demucsEndpoint}
              onChange={(e) => {
                setDraft({ ...draft, demucsEndpoint: e.target.value });
                setHealthStatus('idle');
              }}
              placeholder="http://localhost:8000"
              className="flex-1 rounded-lg border border-stage-border bg-stage-bg px-3 py-2 text-xs font-mono text-white"
            />
            <button
              onClick={checkServer}
              className="px-3 py-2 rounded-lg border border-stage-border bg-stage-bg text-xs font-bold hover:border-cyan-400"
            >
              Test
            </button>
          </div>
          {healthStatus === 'ok' && (
            <div className="text-[11px] text-emerald-400 font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Connected to stem backend!
            </div>
          )}
          {healthStatus === 'fail' && (
            <div className="text-[11px] text-amber-300 font-bold">
              Could not reach server — offline EQ band-splitting will be used automatically.
            </div>
          )}
          <input
            type="password"
            value={draft.demucsApiKey}
            onChange={(e) => setDraft({ ...draft, demucsApiKey: e.target.value })}
            placeholder="Optional API Bearer Token"
            className="rounded-lg border border-stage-border bg-stage-bg px-3 py-2 text-xs text-white"
          />
        </section>

        {/* Playback / Stop Behavior */}
        <section className="flex flex-col gap-2 rounded-xl border border-stage-border bg-stage-panel p-3.5">
          <div className="text-xs font-black uppercase tracking-wider text-amber-300">
            Pad Stop Behavior
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setDraft({ ...draft, stopBehavior: 'quantized' })}
              className={`p-2.5 rounded-lg border text-xs font-bold text-left ${
                draft.stopBehavior === 'quantized'
                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                  : 'border-stage-border bg-stage-bg text-stage-muted'
              }`}
            >
              <div>End of Bar (Smooth)</div>
              <div className="text-[10px] font-normal opacity-80">Waits for next bar line</div>
            </button>
            <button
              onClick={() => setDraft({ ...draft, stopBehavior: 'instant' })}
              className={`p-2.5 rounded-lg border text-xs font-bold text-left ${
                draft.stopBehavior === 'instant'
                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                  : 'border-stage-border bg-stage-bg text-stage-muted'
              }`}
            >
              <div>Instant Stop / Mute</div>
              <div className="text-[10px] font-normal opacity-80">Stops immediately with micro-fade</div>
            </button>
          </div>
        </section>

        {/* MIDI Mapping */}
        <section className="flex flex-col gap-2 rounded-xl border border-stage-border bg-stage-panel p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-300">
              <Radio className="w-4 h-4" />
              MIDI Mapping ({midiConnected ? midiDeviceName : midiSupported ? 'Disconnected' : 'Unsupported'})
            </span>
            {midiSupported && (
              <button
                onClick={onConnectMidi}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold"
              >
                {midiConnected ? 'Reconnect' : 'Connect MIDI'}
              </button>
            )}
          </div>
          <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-1">
            {pads.filter((p) => !p.isEmpty).map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  onStartMidiLearn(p.id);
                  onClose();
                }}
                className="rounded-lg border border-stage-border bg-stage-bg px-2 py-1.5 text-left text-[10.5px] hover:border-cyan-400 transition"
              >
                <div className="font-bold text-white truncate">{p.name}</div>
                <div className="font-mono text-stage-muted">
                  {p.midiNote !== undefined ? `Note ${p.midiNote}` : 'Click to Learn'}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Keyboard Shortcuts */}
        <section className="flex flex-col gap-1.5 rounded-xl border border-stage-border bg-stage-panel p-3.5 text-[11px] text-stage-muted">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-200 mb-1">
            <Keyboard className="w-4 h-4" />
            Keyboard Shortcuts
          </div>
          <div><code className="text-cyan-300">1–5</code> Intro · <code className="text-cyan-300">Q–T</code> Verse · <code className="text-cyan-300">A–G</code> Chorus · <code className="text-cyan-300">Z–B</code> Interlude</div>
          <div><code className="text-red-400">Esc</code> Panic Stop All Pads Immediately</div>
        </section>

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-stage-border bg-stage-panel text-xs font-bold"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onSaveSettings(draft);
              onClose();
            }}
            className="px-5 py-2 rounded-xl bg-cyan-400 text-slate-950 text-xs font-black hover:brightness-110"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}

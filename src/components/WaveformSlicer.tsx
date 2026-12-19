import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Plus,
  Save,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Upload
} from 'lucide-react';
import { analyzeAudioBuffer } from '../engine/audioAnalysis';
import { separateStems } from '../engine/stemSeparator';
import {
  KEY_OPTIONS,
  SECTION_ROWS,
  STEM_COLUMNS,
  type AppSettings,
  type PadConfig,
  type PerformancePreset,
  type SectionId,
  type SliceRegion,
  type StemSeparationResult,
  type StemType
} from '../types/studio';

interface WaveformSlicerProps {
  audioCtx: () => AudioContext;
  settings: AppSettings;
  onSavePreset: (
    preset: PerformancePreset,
    buffers: Record<string, AudioBuffer>
  ) => Promise<void>;
  onCancel: () => void;
}

const DEFAULT_REGION_TEMPLATES: Omit<SliceRegion, 'startSec' | 'endSec'>[] = [
  { id: 'reg-intro-beat', label: 'Intro Beat', sectionId: 'intro', stem: 'beats', loop: true, color: '#ef4444' },
  { id: 'reg-intro-strings', label: 'Intro Strings', sectionId: 'intro', stem: 'strings', loop: true, color: '#3b82f6' },
  { id: 'reg-verse', label: 'Verse Loop', sectionId: 'verse', stem: 'strings', loop: true, color: '#22c55e' },
  { id: 'reg-chorus', label: 'Chorus Loop', sectionId: 'chorus', stem: 'beats', loop: true, color: '#f59e0b' },
  { id: 'reg-interlude-1', label: 'Interlude 1', sectionId: 'interlude', stem: 'interlude', loop: true, color: '#eab308' },
  { id: 'reg-interlude-2', label: 'Interlude 2', sectionId: 'interlude', stem: 'strings', loop: true, color: '#06b6d4' },
  { id: 'reg-outro', label: 'Outro / Ending', sectionId: 'outro', stem: 'fx', loop: false, color: '#a855f7' }
];

function fmtSec(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export function WaveformSlicer({ audioCtx, settings, onSavePreset, onCancel }: WaveformSlicerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewSrcRef = useRef<AudioBufferSourceNode | null>(null);

  const [songName, setSongName] = useState('');
  const [bpm, setBpm] = useState(76);
  const [songKey, setSongKey] = useState('G');
  const [durationSec, setDurationSec] = useState(0);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [sepResult, setSepResult] = useState<StemSeparationResult | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [regions, setRegions] = useState<SliceRegion[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playingRegionId, setPlayingRegionId] = useState<string | null>(null);

  const selected = regions.find((r) => r.id === selectedId) || null;

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const stopPreview = () => {
    if (previewSrcRef.current) {
      try {
        previewSrcRef.current.stop();
        previewSrcRef.current.disconnect();
      } catch {
        /* ignore */
      }
      previewSrcRef.current = null;
    }
    setPlayingRegionId(null);
  };

  const handleFile = async (file: File) => {
    stopPreview();
    setBusy(true);
    setStatusMsg('Decoding & analyzing BPM, key, and waveform…');
    try {
      const ctx = audioCtx();
      const rawBuf = await file.arrayBuffer();
      const blob = new Blob([rawBuf], { type: file.type || 'audio/mpeg' });
      const decoded = await ctx.decodeAudioData(rawBuf.slice(0));
      const analysis = analyzeAudioBuffer(decoded);

      setAudioBlob(blob);
      setSongName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
      setBpm(analysis.bpm);
      setSongKey(analysis.key);
      setDurationSec(analysis.durationSec);
      setPeaks(analysis.waveformPeaks);

      // Default evenly placed musical regions for quick adjustment
      const barSec = (60 / analysis.bpm) * 4;
      const d = analysis.durationSec;
      const mk = (idx: number, startFrac: number, bars: number): SliceRegion => {
        const tpl = DEFAULT_REGION_TEMPLATES[idx];
        const startSec = Number(Math.max(0, Math.min(d - 1, d * startFrac)).toFixed(2));
        const endSec = Number(Math.min(d, startSec + Math.max(barSec * bars, 2)).toFixed(2));
        return { ...tpl, startSec, endSec };
      };
      const initialRegions = [
        mk(0, 0.0, 2),
        mk(1, 0.05, 4),
        mk(2, 0.18, 4),
        mk(3, 0.40, 4),
        mk(4, 0.62, 4),
        mk(5, 0.72, 4),
        mk(6, 0.86, 4)
      ];
      setRegions(initialRegions);
      setSelectedId(initialRegions[0].id);

      // Run two-layer stem separation (Demucs API if configured, else EQ band-split fallback)
      const sep = await separateStems(file, decoded, ctx, settings, setStatusMsg);
      setSepResult(sep);
      setStatusMsg(sep.message);
    } catch (err) {
      setStatusMsg(`Could not decode audio: ${err instanceof Error ? err.message : 'Unsupported format'}`);
    } finally {
      setBusy(false);
    }
  };

  // Render interactive waveform canvas with colored section regions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks.length || durationSec <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    // Draw center line
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Draw region highlights underneath waveform
    regions.forEach((r) => {
      const x1 = (r.startSec / durationSec) * w;
      const x2 = (r.endSec / durationSec) * w;
      const isSel = r.id === selectedId;
      ctx.fillStyle = `${r.color}${isSel ? '44' : '22'}`;
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
      ctx.strokeStyle = isSel ? '#ffffff' : r.color;
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, h);
      ctx.moveTo(x2, 0);
      ctx.lineTo(x2, h);
      ctx.stroke();

      ctx.fillStyle = isSel ? '#ffffff' : r.color;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(r.label, x1 + 4, 14);
    });

    // Draw waveform bars
    const barW = w / peaks.length;
    ctx.fillStyle = '#93c5fd';
    peaks.forEach((p, i) => {
      const bh = Math.max(2, p * (h * 0.72));
      ctx.fillRect(i * barW, (h - bh) / 2, Math.max(1, barW - 1), bh);
    });
  }, [peaks, regions, selectedId, durationSec]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!selected || !durationSec || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const clickedSec = Number((frac * durationSec).toFixed(2));
    // Shift-click sets End point; normal click moves Start point keeping length or snapping cleanly
    if (e.shiftKey) {
      updateRegion(selected.id, { endSec: Math.max(selected.startSec + 0.5, clickedSec) });
    } else {
      const len = Math.max(1, selected.endSec - selected.startSec);
      const nextEnd = Math.min(durationSec, clickedSec + len);
      updateRegion(selected.id, {
        startSec: clickedSec,
        endSec: Number(Math.max(clickedSec + 0.5, nextEnd).toFixed(2))
      });
    }
  };

  const updateRegion = (id: string, patch: Partial<SliceRegion>) => {
    setRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRegion = () => {
    if (!durationSec) return;
    const barSec = (60 / bpm) * 4;
    const id = `reg-${Date.now()}`;
    const newReg: SliceRegion = {
      id,
      label: `Slice ${regions.length + 1}`,
      sectionId: 'interlude',
      stem: 'interlude',
      startSec: 0,
      endSec: Number(Math.min(durationSec, barSec * 2).toFixed(2)),
      loop: true,
      color: '#f59e0b'
    };
    setRegions((prev) => [...prev, newReg]);
    setSelectedId(id);
  };

  const auditionRegion = (r: SliceRegion) => {
    if (playingRegionId === r.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const mixBuf = sepResult?.stemBuffers.mix;
    if (!mixBuf) return;
    const ctx = audioCtx();
    const src = ctx.createBufferSource();
    src.buffer = mixBuf;
    src.loop = r.loop;
    src.loopStart = Math.max(0, r.startSec);
    src.loopEnd = Math.min(mixBuf.duration, Math.max(r.startSec + 0.25, r.endSec));
    src.connect(ctx.destination);
    src.onended = () => {
      if (previewSrcRef.current === src) {
        previewSrcRef.current = null;
        setPlayingRegionId(null);
      }
    };
    src.start(0, src.loopStart, r.loop ? undefined : src.loopEnd - src.loopStart);
    previewSrcRef.current = src;
    setPlayingRegionId(r.id);
  };

  const handleSave = async () => {
    if (!sepResult?.stemBuffers.mix || !audioBlob) return;
    stopPreview();
    setBusy(true);
    setStatusMsg('Building performance pads & saving preset to IndexedDB…');

    const padBuffers: Record<string, AudioBuffer> = {};
    const pads: PadConfig[] = [];
    const shortcuts = ['1', '2', '3', '4', '5', 'Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'X', 'C', 'V', 'B'];
    let scIdx = 0;

    // Populate each (section, stem) cell from matching regions or smart EQ-isolated mix fallbacks
    const defaultSourceForStem = (stem: StemType): { key: 'drums' | 'bass' | 'strings' | 'other' | 'mix'; eq: PadConfig['eqBand'] } => {
      if (sepResult.mode === 'demucs-api') {
        if (stem === 'beats') return { key: 'drums', eq: 'full' };
        if (stem === 'bass') return { key: 'bass', eq: 'full' };
        if (stem === 'strings') return { key: 'strings', eq: 'full' };
        if (stem === 'interlude') return { key: 'other', eq: 'full' };
        return { key: 'mix', eq: 'full' };
      }
      // EQ Band-Splitting fallback when no Demucs backend is connected
      if (stem === 'beats') return { key: 'mix', eq: 'low' };
      if (stem === 'bass') return { key: 'mix', eq: 'low' };
      if (stem === 'strings') return { key: 'mix', eq: 'mid' };
      if (stem === 'interlude') return { key: 'mix', eq: 'high' };
      return { key: 'mix', eq: 'bass-cut' };
    };

    SECTION_ROWS.forEach((row) => {
      const sectionRegion = regions.find((r) => r.sectionId === row.id);
      const startSec = sectionRegion ? sectionRegion.startSec : 0;
      const endSec = sectionRegion ? sectionRegion.endSec : Math.min(durationSec, 8);

      STEM_COLUMNS.forEach((col) => {
        const exactRegion = regions.find((r) => r.sectionId === row.id && r.stem === col.id);
        const reg = exactRegion || sectionRegion;
        const padId = `${row.id}-${col.id}`;
        const srcInfo = defaultSourceForStem(col.id);
        const buf = sepResult.stemBuffers[srcInfo.key] || sepResult.stemBuffers.mix!;
        padBuffers[padId] = buf;

        pads.push({
          id: padId,
          name: exactRegion ? exactRegion.label : `${row.label} ${col.shortLabel.split(' ')[0]}`,
          sectionId: row.id,
          sectionLabel: row.label,
          stem: col.id,
          loop: reg ? reg.loop : row.id !== 'outro',
          volume: col.id === 'fx' ? 0.72 : 0.85,
          muted: false,
          solo: false,
          startSec: exactRegion ? exactRegion.startSec : startSec,
          endSec: exactRegion ? exactRegion.endSec : endSec,
          crossfadeMs: col.id === 'beats' ? 14 : 36,
          keyShortcut: shortcuts[scIdx++],
          eqBand: srcInfo.eq,
          sourceStemKey: srcInfo.key
        });
      });
    });

    const preset: PerformancePreset = {
      id: `preset-${Date.now()}`,
      name: songName.trim() || 'Untitled Live Song',
      bpm,
      key: songKey,
      transpose: 0,
      timeSignature: [4, 4],
      isDemo: false,
      separationMode: sepResult.mode,
      durationSec,
      waveformPeaks: peaks,
      pads,
      regions,
      audioBlob,
      stemBlobs: sepResult.stemBlobs,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await onSavePreset(preset, padBuffers);
    setBusy(false);
  };

  return (
    <main className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 bg-stage-bg">
      <div className="max-w-5xl mx-auto flex flex-col gap-4">
        {/* Upload Header Card */}
        <div className="rounded-2xl border border-stage-border bg-stage-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-black text-white flex items-center gap-2">
              <Scissors className="w-5 h-5 text-cyan-400" />
              Upload Song &amp; Waveform Section Slicer
            </h1>
            <p className="text-xs text-stage-muted mt-0.5">
              Analyze BPM/key, split stems ({settings.demucsEndpoint ? 'Demucs API configured' : 'EQ band-split fallback active'}), and mark loop points.
            </p>
          </div>
          <label className="cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-400 text-slate-950 font-black text-xs hover:brightness-110 transition shrink-0">
            <Upload className="w-4 h-4" />
            Choose .MP3 / .WAV
            <input
              type="file"
              accept=".mp3,.wav,.m4a,.ogg,audio/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {statusMsg && (
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2.5 text-xs font-semibold text-cyan-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0 text-cyan-300" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Song Metadata & Waveform Canvas */}
        {peaks.length > 0 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-stage-border bg-stage-surface p-4">
              <label className="flex flex-col gap-1 text-xs font-semibold text-stage-muted">
                Preset Name
                <input
                  value={songName}
                  onChange={(e) => setSongName(e.target.value)}
                  className="rounded-lg border border-stage-border bg-stage-bg px-3 py-2 text-sm font-bold text-white"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-stage-muted">
                BPM
                <input
                  type="number"
                  min={40}
                  max={220}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value) || 76)}
                  className="rounded-lg border border-stage-border bg-stage-bg px-3 py-2 text-sm font-mono font-bold text-white"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-stage-muted">
                Song Key
                <select
                  value={songKey}
                  onChange={(e) => setSongKey(e.target.value)}
                  className="rounded-lg border border-stage-border bg-stage-bg px-3 py-2 text-sm font-bold text-white"
                >
                  {KEY_OPTIONS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="rounded-2xl border border-stage-border bg-stage-surface p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-stage-muted">
                <span>
                  Click waveform to move <strong className="text-white">{selected?.label || 'region'} Start</strong> · <strong className="text-white">Shift+Click</strong> to set End
                </span>
                <span className="font-mono">{fmtSec(durationSec)} total</span>
              </div>
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                className="w-full h-36 sm:h-44 rounded-xl border border-stage-border cursor-crosshair block"
              />
            </div>

            {/* Region List Editor */}
            <div className="rounded-2xl border border-stage-border bg-stage-surface p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-white">Section Loop Regions</h2>
                <button
                  onClick={addRegion}
                  className="px-2.5 py-1.5 rounded-lg border border-stage-border bg-stage-panel text-xs font-bold flex items-center gap-1 hover:border-cyan-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Region
                </button>
              </div>

              <div className="flex flex-col gap-2">
                {regions.map((r) => {
                  const isSel = r.id === selectedId;
                  return (
                    <div
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={`rounded-xl border p-2.5 grid grid-cols-1 md:grid-cols-[1.3fr_0.9fr_0.9fr_0.75fr_0.75fr_auto] gap-2 items-center cursor-pointer transition ${
                        isSel ? 'border-cyan-400 bg-cyan-500/10' : 'border-stage-border bg-stage-panel'
                      }`}
                    >
                      <input
                        value={r.label}
                        onChange={(e) => updateRegion(r.id, { label: e.target.value })}
                        className="rounded-lg bg-stage-bg border border-stage-border px-2 py-1 text-xs font-bold text-white"
                      />
                      <select
                        value={r.sectionId}
                        onChange={(e) => updateRegion(r.id, { sectionId: e.target.value as SectionId })}
                        className="rounded-lg bg-stage-bg border border-stage-border px-2 py-1 text-xs font-semibold text-white"
                      >
                        {SECTION_ROWS.map((sr) => (
                          <option key={sr.id} value={sr.id}>
                            Row: {sr.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={r.stem}
                        onChange={(e) => updateRegion(r.id, { stem: e.target.value as StemType })}
                        className="rounded-lg bg-stage-bg border border-stage-border px-2 py-1 text-xs font-semibold text-white"
                      >
                        {STEM_COLUMNS.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            Col: {sc.shortLabel}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={durationSec}
                        value={r.startSec}
                        onChange={(e) => updateRegion(r.id, { startSec: Number(e.target.value) })}
                        className="rounded-lg bg-stage-bg border border-stage-border px-2 py-1 text-xs font-mono text-white"
                        title="Start seconds"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={durationSec}
                        value={r.endSec}
                        onChange={(e) => updateRegion(r.id, { endSec: Number(e.target.value) })}
                        className="rounded-lg bg-stage-bg border border-stage-border px-2 py-1 text-xs font-mono text-white"
                        title="End seconds"
                      />
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            auditionRegion(r);
                          }}
                          className={`h-8 w-8 grid place-items-center rounded-lg border transition ${
                            playingRegionId === r.id
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-stage-border bg-stage-bg hover:border-cyan-400'
                          }`}
                          title="Audition loop"
                        >
                          {playingRegionId === r.id ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setRegions((prev) => prev.filter((x) => x.id !== r.id));
                          }}
                          className="h-8 w-8 grid place-items-center rounded-lg border border-stage-border bg-stage-bg text-slate-400 hover:text-red-400"
                          title="Delete region"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stage-border">
                <button
                  onClick={() => {
                    stopPreview();
                    onCancel();
                  }}
                  className="px-4 py-2 rounded-xl border border-stage-border bg-stage-panel text-xs font-bold hover:border-slate-500"
                >
                  Back to Pads
                </button>
                <button
                  disabled={busy}
                  onClick={handleSave}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 hover:brightness-110 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Save Performance Preset
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-stage-border bg-stage-surface/50 p-10 text-center flex flex-col items-center gap-2">
            <Upload className="w-8 h-8 text-cyan-400" />
            <div className="text-sm font-bold text-white">No song loaded yet</div>
            <p className="text-xs text-stage-muted max-w-md">
              Upload any full worship or performance song (.mp3 / .wav) to analyze its BPM and key, visually slice Intro Beat, Intro Strings, Verse, Chorus, Interlude 1/2, and Outro loops, and save it to your offline stage setlist.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

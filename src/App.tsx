import { useCallback, useEffect, useRef, useState } from 'react';
import { PerformanceGrid } from './components/PerformanceGrid';
import { PresetSidebar } from './components/PresetSidebar';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { WaveformSlicer } from './components/WaveformSlicer';
import { LiveStemAudioEngine, type EngineSnapshot } from './engine/audioEngine';
import { buildWorshipDemoPack } from './engine/demoPack';
import {
  DEFAULT_SETTINGS,
  deletePreset,
  listPresets,
  loadSettings,
  savePreset,
  saveSettings
} from './engine/storage';
import { useMidiAndKeys } from './hooks/useMidiAndKeys';
import { useWakeLock } from './hooks/useWakeLock';
import type {
  AppSettings,
  PadConfig,
  PerformancePreset,
  QuantizeMode,
  SectionId
} from './types/studio';

const EMPTY_SNAPSHOT: EngineSnapshot = {
  bpm: 76,
  beatInBar: 1,
  barNumber: 1,
  beatProgress: 0,
  transpose: 0,
  quantize: 'bar1',
  clockRunning: false,
  pads: {}
};

export default function App() {
  const engineRef = useRef<LiveStemAudioEngine | null>(null);
  const demoBuffersRef = useRef<Record<string, AudioBuffer>>({});
  const tapTimesRef = useRef<number[]>([]);

  const [presets, setPresets] = useState<PerformancePreset[]>([]);
  const [activePreset, setActivePreset] = useState<PerformancePreset | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [snapshot, setSnapshot] = useState<EngineSnapshot>(EMPTY_SNAPSHOT);
  const [clickEnabled, setClickEnabled] = useState(false);

  const [view, setView] = useState<'grid' | 'slicer'>('grid');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  // Keep screen awake during live performance
  const wakeLock = useWakeLock(true);

  // Apply stage mode contrast class
  useEffect(() => {
    document.body.classList.toggle('stage-mode', settings.stageMode);
  }, [settings.stageMode]);

  // Boot precision Web Audio Engine + load IndexedDB presets + synthesize Worship Demo Pack
  useEffect(() => {
    const engine = new LiveStemAudioEngine();
    engineRef.current = engine;
    engine.setSnapshotListener(setSnapshot);

    const init = async () => {
      const savedSettings = await loadSettings();
      setSettings(savedSettings);
      engine.setQuantize(savedSettings.defaultQuantize);
      engine.setStopBehavior(savedSettings.stopBehavior);

      const savedPresets = await listPresets();
      const ctx = engine.ensureContext();
      const demo = buildWorshipDemoPack(ctx);
      demoBuffersRef.current = demo.buffers;

      const all = [demo.preset, ...savedPresets.filter((p) => p.id !== demo.preset.id)];
      setPresets(all);
      loadPresetIntoEngine(demo.preset, demo.buffers);
    };

    init();

    return () => {
      engine.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPresetIntoEngine = useCallback(
    async (preset: PerformancePreset, explicitBuffers?: Record<string, AudioBuffer>) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.clearBuffers();
      engine.setBpm(preset.bpm);
      engine.setTranspose(preset.transpose || 0);
      engine.setPadConfigs(preset.pads);

      if (explicitBuffers) {
        Object.entries(explicitBuffers).forEach(([padId, buf]) => engine.setPadBuffer(padId, buf));
      } else if (preset.isDemo) {
        Object.entries(demoBuffersRef.current).forEach(([padId, buf]) => engine.setPadBuffer(padId, buf));
      } else if (preset.audioBlob || preset.stemBlobs) {
        const ctx = engine.ensureContext();
        const mixBuf = preset.audioBlob ? await engine.decodeBlob(preset.audioBlob) : null;
        const decodedStems: Record<string, AudioBuffer> = {};
        if (preset.stemBlobs) {
          for (const [k, blob] of Object.entries(preset.stemBlobs)) {
            if (blob) {
              decodedStems[k] = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
            }
          }
        }
        preset.pads.forEach((pad) => {
          const buf = (pad.sourceStemKey && decodedStems[pad.sourceStemKey]) || mixBuf;
          if (buf) engine.setPadBuffer(pad.id, buf);
        });
      }

      setActivePreset(preset);
      engine.startClock();
    },
    []
  );

  const handleTriggerPad = useCallback((padId: string) => {
    engineRef.current?.togglePad(padId);
  }, []);

  const handleLaunchScene = useCallback((sectionId: SectionId) => {
    engineRef.current?.launchScene(sectionId, true);
  }, []);

  const handleUpdatePad = useCallback((updated: PadConfig) => {
    engineRef.current?.updatePadConfig(updated);
    setActivePreset((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        pads: prev.pads.map((p) => (p.id === updated.id ? updated : p))
      };
      if (!next.isDemo) savePreset(next).catch(() => {});
      return next;
    });
  }, []);

  const handleAssignMidiNote = useCallback(
    (padId: string, midiNote: number) => {
      setActivePreset((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          pads: prev.pads.map((p) => (p.id === padId ? { ...p, midiNote } : p))
        };
        if (!next.isDemo) savePreset(next).catch(() => {});
        return next;
      });
      showToast(`Mapped MIDI Note ${midiNote}`);
    },
    [showToast]
  );

  const handlePanicStop = useCallback(() => {
    engineRef.current?.panicStop(true);
    showToast('Panic Stop — all pads halted');
  }, [showToast]);

  const handleFadeOut = useCallback(() => {
    engineRef.current?.panicStop(false);
    showToast('Fading out active pads (2.2s)…');
  }, [showToast]);

  const midiKeys = useMidiAndKeys({
    pads: activePreset?.pads || [],
    enabled: view === 'grid' && !settingsOpen && !sidebarOpen,
    onTriggerPad: handleTriggerPad,
    onPanicStop: handlePanicStop,
    onAssignMidiNote: handleAssignMidiNote
  });

  const handleBpmChange = (bpm: number) => {
    const clamped = Math.max(40, Math.min(220, Math.round(bpm)));
    engineRef.current?.setBpm(clamped);
    setActivePreset((prev) => (prev ? { ...prev, bpm: clamped } : prev));
  };

  const handleTapTempo = () => {
    const now = performance.now();
    if (tapTimesRef.current.length && now - tapTimesRef.current[tapTimesRef.current.length - 1] > 2400) {
      tapTimesRef.current = [];
    }
    tapTimesRef.current.push(now);
    if (tapTimesRef.current.length > 6) tapTimesRef.current.shift();
    if (tapTimesRef.current.length >= 2) {
      let sum = 0;
      for (let i = 1; i < tapTimesRef.current.length; i++) {
        sum += tapTimesRef.current[i] - tapTimesRef.current[i - 1];
      }
      handleBpmChange(60000 / (sum / (tapTimesRef.current.length - 1)));
    }
  };

  const handleQuantizeChange = (q: QuantizeMode) => {
    engineRef.current?.setQuantize(q);
    const next = { ...settings, defaultQuantize: q };
    setSettings(next);
    saveSettings(next).catch(() => {});
  };

  const handleTransposeChange = (st: number) => {
    const clamped = Math.max(-12, Math.min(12, st));
    engineRef.current?.setTranspose(clamped);
    setActivePreset((prev) => (prev ? { ...prev, transpose: clamped } : prev));
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    engineRef.current?.setStopBehavior(next.stopBehavior);
    engineRef.current?.setQuantize(next.defaultQuantize);
    saveSettings(next).catch(() => {});
    showToast('Settings saved');
  };

  const handleSaveNewPreset = async (preset: PerformancePreset, buffers: Record<string, AudioBuffer>) => {
    await savePreset(preset);
    setPresets((prev) => [preset, ...prev.filter((p) => p.id !== preset.id)]);
    await loadPresetIntoEngine(preset, buffers);
    setView('grid');
    showToast(`Saved "${preset.name}" to Live Setlist`);
  };

  const handleDeletePreset = async (id: string) => {
    await deletePreset(id);
    setPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activePreset?.id === id && next.length > 0) {
        loadPresetIntoEngine(next[0]);
      }
      return next;
    });
    showToast('Preset removed from setlist');
  };

  return (
    <div className="h-dvh w-full flex flex-col bg-stage-bg text-stage-text overflow-hidden">
      <TopBar
        presetName={activePreset?.name || 'Loading…'}
        bpm={snapshot.bpm}
        beatInBar={snapshot.beatInBar}
        barNumber={snapshot.barNumber}
        clockRunning={snapshot.clockRunning}
        quantize={snapshot.quantize}
        songKey={activePreset?.key || 'G'}
        transpose={activePreset?.transpose || 0}
        stageMode={settings.stageMode}
        view={view}
        wakeLockActive={wakeLock.active}
        midiConnected={midiKeys.midiConnected}
        clickEnabled={clickEnabled}
        onToggleSidebar={() => setSidebarOpen(true)}
        onChangeView={setView}
        onBpmChange={handleBpmChange}
        onTapTempo={handleTapTempo}
        onQuantizeChange={handleQuantizeChange}
        onTransposeChange={handleTransposeChange}
        onToggleStageMode={() => {
          const next = { ...settings, stageMode: !settings.stageMode };
          setSettings(next);
          saveSettings(next).catch(() => {});
        }}
        onToggleClick={() => {
          const next = !clickEnabled;
          setClickEnabled(next);
          if (engineRef.current) engineRef.current.clickEnabled = next;
        }}
        onConnectMidi={async () => {
          const ok = await midiKeys.connectMidi();
          showToast(ok ? 'MIDI ready — press any pad note' : 'Web MIDI unavailable on this browser');
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onFadeOut={handleFadeOut}
        onPanicStop={handlePanicStop}
      />

      {view === 'grid' ? (
        <PerformanceGrid
          pads={activePreset?.pads || []}
          runtimePads={snapshot.pads}
          stageMode={settings.stageMode}
          learningPadId={midiKeys.learningPadId}
          onTriggerPad={handleTriggerPad}
          onLaunchScene={handleLaunchScene}
          onUpdatePad={handleUpdatePad}
          onCancelMidiLearn={() => midiKeys.setLearningPadId(null)}
        />
      ) : (
        <WaveformSlicer
          audioCtx={() => engineRef.current!.ensureContext()}
          settings={settings}
          onSavePreset={handleSaveNewPreset}
          onCancel={() => setView('grid')}
        />
      )}

      <PresetSidebar
        open={sidebarOpen}
        presets={presets}
        activePresetId={activePreset?.id || ''}
        onClose={() => setSidebarOpen(false)}
        onSelectPreset={(p) => loadPresetIntoEngine(p)}
        onDeletePreset={handleDeletePreset}
        onGoToUpload={() => setView('slicer')}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        pads={activePreset?.pads || []}
        midiSupported={midiKeys.midiSupported}
        midiConnected={midiKeys.midiConnected}
        midiDeviceName={midiKeys.midiDeviceName}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onStartMidiLearn={(padId) => {
          midiKeys.setLearningPadId(padId);
          setView('grid');
          showToast('MIDI Learn active — hit a note on your controller');
        }}
        onConnectMidi={midiKeys.connectMidi}
      />

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-full border border-cyan-400/60 bg-stage-surface/95 px-4 py-2 text-xs font-bold text-white shadow-2xl pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}

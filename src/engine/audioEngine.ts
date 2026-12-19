import type {
  PadConfig,
  PadPlayState,
  PadRuntimeState,
  QuantizeMode,
  SectionId,
  StopBehavior
} from '../types/studio';

interface PendingAction {
  padId: string;
  action: 'start' | 'stop';
  targetTime: number; // AudioContext time in seconds
}

interface ActiveLoopVoice {
  padId: string;
  buffer: AudioBuffer;
  startSec: number;
  loopLenSec: number;
  crossfadeSec: number;
  loop: boolean;
  /** AudioContext time when current iteration began */
  cycleStartTime: number;
  /** AudioContext time up to which loop iterations have already been scheduled */
  nextCycleTime: number;
  /** Master pad gain node (user volume, mute, solo) */
  padGain: GainNode;
  /** EQ filter chain tail connected to padGain */
  filterInput: AudioNode;
  /** Active BufferSource nodes for instant cleanup / fade */
  sources: Set<AudioBufferSourceNode>;
  stopped: boolean;
}

export interface EngineSnapshot {
  bpm: number;
  beatInBar: number;
  barNumber: number;
  beatProgress: number; // 0..1 within current beat
  transpose: number;
  quantize: QuantizeMode;
  clockRunning: boolean;
  pads: Record<string, PadRuntimeState>;
}

const LOOKAHEAD_SEC = 0.14; // schedule audio events 140ms ahead with sample precision

/**
 * Precision Web Audio Engine for LiveStem Pad.
 * Uses AudioContext.currentTime + requestAnimationFrame lookahead scheduling
 * (NO setTimeout / setInterval audio triggers!).
 */
export class LiveStemAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  private bpm = 76;
  private beatsPerBar = 4;
  private transpose = 0;
  private quantize: QuantizeMode = 'bar1';
  private stopBehavior: StopBehavior = 'quantized';

  private clockOrigin = 0;
  private clockRunning = false;

  private padConfigs = new Map<string, PadConfig>();
  private padBuffers = new Map<string, AudioBuffer>();
  private activeVoices = new Map<string, ActiveLoopVoice>();
  private pendingActions = new Map<string, PendingAction>();
  private queuedStopTargets = new Map<string, number>();

  private rafId: number | null = null;
  private onSnapshot: ((snap: EngineSnapshot) => void) | null = null;
  private lastEmit = 0;

  // Optional one-shot metronome cue on downbeat during testing
  public clickEnabled = false;
  private lastScheduledBeatIndex = -1;

  public setSnapshotListener(cb: (snap: EngineSnapshot) => void): void {
    this.onSnapshot = cb;
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });

      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -6;
      this.limiter.knee.value = 12;
      this.limiter.ratio.value = 8;
      this.limiter.attack.value = 0.002;
      this.limiter.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;

      this.limiter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.clockOrigin = this.ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.ensureLoop();
    return this.ctx;
  }

  public getContext(): AudioContext {
    return this.ensureContext();
  }

  public startClock(): void {
    const ctx = this.ensureContext();
    if (!this.clockRunning) {
      this.clockOrigin = ctx.currentTime;
      this.lastScheduledBeatIndex = -1;
      this.clockRunning = true;
    }
  }

  public setBpm(nextBpm: number): void {
    const clamped = Math.max(40, Math.min(220, Math.round(nextBpm)));
    if (clamped === this.bpm) return;
    if (this.ctx && this.clockRunning) {
      // Preserve current beat phase smoothly when nudging BPM live
      const now = this.ctx.currentTime;
      const elapsedBeats = (now - this.clockOrigin) * (this.bpm / 60);
      this.bpm = clamped;
      this.clockOrigin = now - elapsedBeats * (60 / this.bpm);
    } else {
      this.bpm = clamped;
    }
  }

  public getBpm(): number {
    return this.bpm;
  }

  public setTranspose(semitones: number): void {
    this.transpose = Math.max(-12, Math.min(12, semitones));
    const rate = Math.pow(2, this.transpose / 12);
    // Apply pitch shift to melodic/harmonic stems while keeping drums untransposed
    this.activeVoices.forEach((voice) => {
      const cfg = this.padConfigs.get(voice.padId);
      if (!cfg || cfg.stem === 'beats') return;
      voice.sources.forEach((src) => {
        try {
          src.playbackRate.setTargetAtTime(rate, this.ctx!.currentTime, 0.02);
        } catch {
          /* ignore */
        }
      });
    });
  }

  public setQuantize(mode: QuantizeMode): void {
    this.quantize = mode;
  }

  public setStopBehavior(mode: StopBehavior): void {
    this.stopBehavior = mode;
  }

  public setPadConfigs(pads: PadConfig[]): void {
    this.padConfigs.clear();
    pads.forEach((p) => this.padConfigs.set(p.id, p));
    this.refreshAllGains();
  }

  public updatePadConfig(pad: PadConfig): void {
    this.padConfigs.set(pad.id, pad);
    this.refreshAllGains();
  }

  public setPadBuffer(padId: string, buffer: AudioBuffer): void {
    this.padBuffers.set(padId, buffer);
  }

  public clearBuffers(): void {
    this.panicStop(true);
    this.padBuffers.clear();
  }

  public getPadBuffer(padId: string): AudioBuffer | undefined {
    return this.padBuffers.get(padId);
  }

  public async decodeBlob(blob: Blob): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const buf = await blob.arrayBuffer();
    return ctx.decodeAudioData(buf.slice(0));
  }

  private getBeatDuration(): number {
    return 60 / this.bpm;
  }

  private getNextQuantizedTime(now: number, overrideMode?: QuantizeMode): number {
    const mode = overrideMode || this.quantize;
    if (mode === 'off') return now + 0.008;

    const beatSec = this.getBeatDuration();
    const elapsedBeats = Math.max(0, (now - this.clockOrigin) / beatSec);
    let stepBeats = 1;
    if (mode === 'quarter') stepBeats = 0.25;
    else if (mode === 'bar1') stepBeats = this.beatsPerBar;
    else if (mode === 'bar2') stepBeats = this.beatsPerBar * 2;
    else if (mode === 'bar4') stepBeats = this.beatsPerBar * 4;

    const nextStep = Math.ceil((elapsedBeats + 0.02) / stepBeats) * stepBeats;
    return this.clockOrigin + nextStep * beatSec;
  }

  private getEndOfBarTime(now: number): number {
    return this.getNextQuantizedTime(now, 'bar1');
  }

  /**
   * Toggle a single pad with Remixlive-style quantized launch & stop behavior.
   */
  public togglePad(padId: string): void {
    const cfg = this.padConfigs.get(padId);
    if (!cfg || cfg.isEmpty || !this.padBuffers.has(padId)) return;

    const ctx = this.ensureContext();
    if (!this.clockRunning) this.startClock();
    const now = ctx.currentTime;

    const pending = this.pendingActions.get(padId);
    const active = this.activeVoices.get(padId);

    // Cancel a queued start if tapped again before launch
    if (pending && pending.action === 'start') {
      this.pendingActions.delete(padId);
      return;
    }

    // Cancel a queued stop if tapped again (keep playing!)
    if (active && pending && pending.action === 'stop') {
      this.pendingActions.delete(padId);
      this.queuedStopTargets.delete(padId);
      return;
    }

    if (active) {
      if (this.stopBehavior === 'instant' || this.quantize === 'off') {
        this.fadeAndStopVoice(padId, now, 0.045);
      } else {
        const target = this.getEndOfBarTime(now);
        this.pendingActions.set(padId, { padId, action: 'stop', targetTime: target });
        this.queuedStopTargets.set(padId, target);
      }
      return;
    }

    const launchTime = this.getNextQuantizedTime(now);
    this.pendingActions.set(padId, { padId, action: 'start', targetTime: launchTime });
  }

  /**
   * Launch an entire row/scene (e.g. Intro Beat + Intro Strings) together on the exact same beat!
   * Optionally stops playing pads from other rows for clean section transitions.
   */
  public launchScene(sectionId: SectionId, stopOtherRows = true): void {
    const ctx = this.ensureContext();
    if (!this.clockRunning) this.startClock();
    const now = ctx.currentTime;
    const launchTime = this.getNextQuantizedTime(now);

    this.padConfigs.forEach((cfg) => {
      if (cfg.isEmpty || !this.padBuffers.has(cfg.id)) return;
      if (cfg.sectionId === sectionId) {
        if (!this.activeVoices.has(cfg.id)) {
          this.pendingActions.set(cfg.id, { padId: cfg.id, action: 'start', targetTime: launchTime });
        } else {
          // Keep it playing if it was queued to stop
          if (this.pendingActions.get(cfg.id)?.action === 'stop') {
            this.pendingActions.delete(cfg.id);
            this.queuedStopTargets.delete(cfg.id);
          }
        }
      } else if (stopOtherRows && this.activeVoices.has(cfg.id)) {
        if (this.stopBehavior === 'instant' || this.quantize === 'off') {
          this.fadeAndStopVoice(cfg.id, now, 0.055);
        } else {
          this.pendingActions.set(cfg.id, { padId: cfg.id, action: 'stop', targetTime: launchTime });
          this.queuedStopTargets.set(cfg.id, launchTime);
        }
      } else if (stopOtherRows && this.pendingActions.get(cfg.id)?.action === 'start') {
        this.pendingActions.delete(cfg.id);
      }
    });
  }

  /**
   * Immediate Panic Stop or smooth musical Fade Out.
   */
  public panicStop(instant = false): void {
    this.pendingActions.clear();
    this.queuedStopTargets.clear();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const fadeSec = instant ? 0.02 : 2.2;
    Array.from(this.activeVoices.keys()).forEach((id) => {
      this.fadeAndStopVoice(id, now, fadeSec);
    });
  }

  public refreshAllGains(): void {
    if (!this.ctx) return;
    let hasSolo = false;
    this.padConfigs.forEach((p) => {
      if (p.solo) hasSolo = true;
    });
    const now = this.ctx.currentTime;
    this.activeVoices.forEach((voice) => {
      const cfg = this.padConfigs.get(voice.padId);
      if (!cfg) return;
      const audible = hasSolo ? cfg.solo && !cfg.muted : !cfg.muted;
      const target = audible ? Math.max(0, Math.min(1, cfg.volume)) : 0;
      voice.padGain.gain.setTargetAtTime(target, now, 0.015);
    });
  }

  private getEffectiveGain(cfg: PadConfig): number {
    let hasSolo = false;
    this.padConfigs.forEach((p) => {
      if (p.solo) hasSolo = true;
    });
    if (cfg.muted) return 0;
    if (hasSolo && !cfg.solo) return 0;
    return Math.max(0, Math.min(1, cfg.volume));
  }

  private buildEqChain(ctx: AudioContext, cfg: PadConfig, output: AudioNode): AudioNode {
    const band = cfg.eqBand || 'full';
    if (band === 'full') return output;

    if (band === 'low') {
      // Drums/Bass punch isolation (< 210 Hz)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 210;
      lp.Q.value = 0.7;
      lp.connect(output);
      return lp;
    }
    if (band === 'bass-cut') {
      // Keep highs/mids cleanly above bassline
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 240;
      hp.Q.value = 0.7;
      hp.connect(output);
      return hp;
    }
    if (band === 'mid') {
      // Strings/Keys/Vocals warmth (200 Hz .. 3200 Hz)
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 200;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      hp.connect(lp);
      lp.connect(output);
      return hp;
    }
    // high (> 2600 Hz — air, hats, shimmer interludes)
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    hp.Q.value = 0.8;
    hp.connect(output);
    return hp;
  }

  /**
   * Schedule one gapless loop iteration with sample-accurate micro-crossfades to prevent clicks.
   */
  private scheduleVoiceIteration(voice: ActiveLoopVoice, when: number): void {
    const ctx = this.ctx;
    const cfg = this.padConfigs.get(voice.padId);
    if (!ctx || !cfg || voice.stopped) return;

    const src = ctx.createBufferSource();
    src.buffer = voice.buffer;
    if (cfg.stem !== 'beats' && this.transpose !== 0) {
      src.playbackRate.value = Math.pow(2, this.transpose / 12);
    }

    const env = ctx.createGain();
    const cf = Math.min(voice.crossfadeSec, voice.loopLenSec * 0.25);
    const endAt = when + voice.loopLenSec;

    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(1.0, when + Math.max(0.004, cf));
    env.gain.setValueAtTime(1.0, Math.max(when + cf, endAt - cf));
    env.gain.linearRampToValueAtTime(0.0001, endAt + (voice.loop ? cf : 0.01));

    src.connect(env);
    env.connect(voice.filterInput);

    voice.sources.add(src);
    src.onended = () => {
      voice.sources.delete(src);
      try {
        src.disconnect();
        env.disconnect();
      } catch {
        /* ignore */
      }
      if (!voice.loop && !voice.stopped && this.activeVoices.get(voice.padId) === voice) {
        this.activeVoices.delete(voice.padId);
      }
    };

    const safeStart = Math.max(0, Math.min(voice.buffer.duration - 0.02, voice.startSec));
    const safeDur = Math.max(0.05, Math.min(voice.buffer.duration - safeStart, voice.loopLenSec + (voice.loop ? cf : 0.01)));
    src.start(when, safeStart, safeDur);

    voice.cycleStartTime = when;
    voice.nextCycleTime = when + voice.loopLenSec;
  }

  private beginPadVoice(padId: string, startTime: number): void {
    const ctx = this.ctx;
    const cfg = this.padConfigs.get(padId);
    const buffer = this.padBuffers.get(padId);
    if (!ctx || !cfg || !buffer || !this.limiter) return;

    // Clean any lingering voice for this pad
    if (this.activeVoices.has(padId)) {
      this.fadeAndStopVoice(padId, startTime, 0.02);
    }

    const startSec = Math.max(0, Math.min(buffer.duration - 0.08, cfg.startSec || 0));
    const rawEnd = cfg.endSec > startSec + 0.08 ? cfg.endSec : buffer.duration;
    const endSec = Math.min(buffer.duration, rawEnd);
    const loopLenSec = Math.max(0.12, endSec - startSec);
    const crossfadeSec = Math.max(0.005, Math.min(0.12, (cfg.crossfadeMs || 18) / 1000));

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(this.getEffectiveGain(cfg), startTime);
    padGain.connect(this.limiter);

    const filterInput = this.buildEqChain(ctx, cfg, padGain);

    const voice: ActiveLoopVoice = {
      padId,
      buffer,
      startSec,
      loopLenSec,
      crossfadeSec,
      loop: cfg.loop,
      cycleStartTime: startTime,
      nextCycleTime: startTime,
      padGain,
      filterInput,
      sources: new Set(),
      stopped: false
    };

    this.activeVoices.set(padId, voice);
    this.scheduleVoiceIteration(voice, startTime);
  }

  private fadeAndStopVoice(padId: string, stopAt: number, fadeSec: number): void {
    const ctx = this.ctx;
    const voice = this.activeVoices.get(padId);
    if (!ctx || !voice) return;
    voice.stopped = true;
    this.activeVoices.delete(padId);
    this.queuedStopTargets.delete(padId);

    const t0 = Math.max(ctx.currentTime, stopAt);
    const dur = Math.max(0.015, fadeSec);
    try {
      voice.padGain.gain.cancelScheduledValues(t0);
      voice.padGain.gain.setValueAtTime(Math.max(0.0001, voice.padGain.gain.value || 1), t0);
      voice.padGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } catch {
      /* ignore */
    }
    voice.sources.forEach((src) => {
      try {
        src.stop(t0 + dur + 0.03);
      } catch {
        /* already stopped */
      }
    });
  }

  private scheduleClick(time: number, accent: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(accent ? 0.08 : 0.04, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  /**
   * Lookahead scheduler tick driven by requestAnimationFrame (zero setTimeout/setInterval audio triggers).
   */
  private tick = (nowPerf: number): void => {
    if (this.ctx && this.ctx.state === 'running') {
      const now = this.ctx.currentTime;
      const horizon = now + LOOKAHEAD_SEC;

      // 1. Optional quantized metronome click
      if (this.clockRunning && this.clickEnabled) {
        const beatSec = this.getBeatDuration();
        const currBeat = Math.floor((now - this.clockOrigin) / beatSec);
        const targetBeat = Math.floor((horizon - this.clockOrigin) / beatSec);
        for (let b = Math.max(this.lastScheduledBeatIndex + 1, currBeat); b <= targetBeat; b++) {
          if (b < 0) continue;
          const btTime = this.clockOrigin + b * beatSec;
          if (btTime >= now - 0.005) {
            this.scheduleClick(btTime, b % this.beatsPerBar === 0);
          }
          this.lastScheduledBeatIndex = b;
        }
      }

      // 2. Dispatch pending quantized pad start / stop actions inside lookahead window
      Array.from(this.pendingActions.entries()).forEach(([id, act]) => {
        if (act.targetTime <= horizon) {
          this.pendingActions.delete(id);
          if (act.action === 'start') {
            this.beginPadVoice(id, Math.max(now + 0.004, act.targetTime));
          } else {
            this.fadeAndStopVoice(id, Math.max(now, act.targetTime), 0.06);
          }
        }
      });

      // 3. Schedule upcoming seamless loop iterations before the current one ends
      this.activeVoices.forEach((voice) => {
        if (!voice.loop || voice.stopped) return;
        const stopTarget = this.queuedStopTargets.get(voice.padId);
        if (voice.nextCycleTime <= horizon) {
          if (stopTarget !== undefined && voice.nextCycleTime >= stopTarget - 0.01) return;
          this.scheduleVoiceIteration(voice, Math.max(now + 0.004, voice.nextCycleTime));
        }
      });
    }

    // 4. Emit UI snapshot at ~30fps for smooth circular progress rings & beat indicator
    if (this.onSnapshot && nowPerf - this.lastEmit >= 33) {
      this.lastEmit = nowPerf;
      this.onSnapshot(this.buildSnapshot());
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private buildSnapshot(): EngineSnapshot {
    const now = this.ctx ? this.ctx.currentTime : 0;
    const beatSec = this.getBeatDuration();
    const totalBeats = this.clockRunning ? Math.max(0, (now - this.clockOrigin) / beatSec) : 0;
    const beatIdx = Math.floor(totalBeats);

    const pads: Record<string, PadRuntimeState> = {};
    this.padConfigs.forEach((cfg, id) => {
      const pending = this.pendingActions.get(id);
      const voice = this.activeVoices.get(id);
      let playState: PadPlayState = 'stopped';
      let progress = 0;

      if (voice) {
        playState = pending?.action === 'stop' ? 'queued-stop' : 'playing';
        if (now >= voice.cycleStartTime) {
          const raw = (now - voice.cycleStartTime) / Math.max(0.05, voice.loopLenSec);
          progress = voice.loop ? raw % 1 : Math.min(1, raw);
        }
      } else if (pending?.action === 'start') {
        playState = 'queued-start';
      }

      pads[id] = {
        playState,
        progress,
        activeVolume: cfg.volume
      };
    });

    return {
      bpm: this.bpm,
      beatInBar: (beatIdx % this.beatsPerBar) + 1,
      barNumber: Math.floor(beatIdx / this.beatsPerBar) + 1,
      beatProgress: totalBeats % 1,
      transpose: this.transpose,
      quantize: this.quantize,
      clockRunning: this.clockRunning,
      pads
    };
  }

  private ensureLoop(): void {
    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.panicStop(true);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

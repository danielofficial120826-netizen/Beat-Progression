import { KEY_OPTIONS } from '../types/studio';

export interface SongAnalysis {
  bpm: number;
  key: string;
  durationSec: number;
  waveformPeaks: number[];
}

/**
 * Compute downsampled peak envelope for the visual Waveform Section Slicer.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, bars = 260): number[] {
  const ch0 = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(ch0.length / bars));
  const peaks: number[] = new Array(bars).fill(0);
  let maxPeak = 1e-6;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(ch0.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 120));
    for (let j = start; j < end; j += step) {
      const v = Math.abs(ch0[j]);
      if (v > peak) peak = v;
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number((p / maxPeak).toFixed(3)));
}

/**
 * Fast offline BPM estimation via low-band energy onset autocorrelation.
 */
export function estimateBpmFromBuffer(buffer: AudioBuffer): number {
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);
  const hop = Math.max(256, Math.round(sr * 0.02)); // 20ms hop
  const maxSamples = Math.min(ch.length, sr * 90); // scan up to 90s for crisp pulse
  const frames = Math.floor(maxSamples / hop);
  if (frames < 80) return 76;

  const env = new Float32Array(frames);
  let prev = 0;
  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    let sum = 0;
    for (let i = 0; i < hop; i++) {
      const s = ch[start + i];
      sum += s * s;
    }
    const rms = Math.sqrt(sum / hop);
    env[f] = Math.max(0, rms - prev);
    prev = rms;
  }

  const dt = hop / sr;
  let bestBpm = 76;
  let bestScore = -1;

  for (let bpm = 60; bpm <= 160; bpm += 1) {
    const lag = Math.round(60 / bpm / dt);
    if (lag < 2 || lag >= frames * 0.5) continue;
    let corr = 0;
    const lim = frames - lag;
    for (let i = 0; i < lim; i++) {
      corr += env[i] * env[i + lag];
    }
    corr /= lim;
    if (corr > bestScore) {
      bestScore = corr;
      bestBpm = bpm;
    }
  }

  return bestBpm;
}

/**
 * Lightweight DFT-based pitch-class profile to estimate the song's likely key offline.
 */
export function estimateKeyFromBuffer(buffer: AudioBuffer): string {
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);
  const N = 4096;
  const slices = 10;
  const chroma = new Float32Array(12);
  const maxStart = Math.max(0, ch.length - N);

  for (let s = 0; s < slices; s++) {
    const offset = Math.floor((maxStart / Math.max(1, slices - 1)) * s);
    // Probe target frequencies for C2..B4 using fast Goertzel checks
    for (let midi = 36; midi <= 71; midi++) {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const omega = (2 * Math.PI * freq) / sr;
      const coeff = 2 * Math.cos(omega);
      let s1 = 0;
      let s2 = 0;
      const winLen = Math.min(2048, ch.length - offset);
      for (let i = 0; i < winLen; i += 2) {
        const x = ch[offset + i] || 0;
        const s0 = x + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const mag = Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2));
      chroma[midi % 12] += mag;
    }
  }

  // Krumhansl-like major triad correlation
  const majProfile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  let bestKeyIdx = 0;
  let bestVal = -1;
  for (let k = 0; k < 12; k++) {
    let score = 0;
    for (let i = 0; i < 12; i++) {
      score += chroma[(k + i) % 12] * majProfile[i];
    }
    if (score > bestVal) {
      bestVal = score;
      bestKeyIdx = k;
    }
  }
  return KEY_OPTIONS[bestKeyIdx] || 'G';
}

export function analyzeAudioBuffer(buffer: AudioBuffer): SongAnalysis {
  return {
    bpm: estimateBpmFromBuffer(buffer),
    key: estimateKeyFromBuffer(buffer),
    durationSec: buffer.duration,
    waveformPeaks: extractWaveformPeaks(buffer, 260)
  };
}

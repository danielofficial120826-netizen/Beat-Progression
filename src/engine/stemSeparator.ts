import type { AppSettings, StemSeparationResult } from '../types/studio';

export type StemKey = 'drums' | 'bass' | 'strings' | 'other' | 'vocals';

/**
 * Two-Layer Stem Separation Service:
 *  - Layer 1 (Studio Quality): Connects to a Demucs / Spleeter / Lalal-style REST backend endpoint.
 *  - Layer 2 (Offline Fallback): Zero-latency Web Audio real-time EQ band isolation (Low / Mid / High)
 *    so the app always works immediately with zero internet or backend setup.
 */
export async function separateStems(
  file: File,
  mixBuffer: AudioBuffer,
  ctx: AudioContext,
  settings: AppSettings,
  onProgress?: (msg: string) => void
): Promise<StemSeparationResult> {
  const endpoint = settings.demucsEndpoint.trim();

  // Attempt Layer 1 only when the user has configured an endpoint URL
  if (endpoint) {
    try {
      onProgress?.('Uploading to Demucs/Spleeter stem separation backend…');
      const formData = new FormData();
      formData.append('file', file);
      const headers: Record<string, string> = {};
      if (settings.demucsApiKey.trim()) {
        headers['Authorization'] = `Bearer ${settings.demucsApiKey.trim()}`;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 180_000);
      const resp = await fetch(`${endpoint.replace(/\/$/, '')}/separate`, {
        method: 'POST',
        headers,
        body: formData,
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!resp.ok) {
        throw new Error(`Stem backend returned HTTP ${resp.status}`);
      }

      const payload = (await resp.json()) as {
        stems?: Partial<Record<StemKey, string>>;
      };
      if (!payload.stems) {
        throw new Error('Backend response missing "stems" URL map.');
      }

      const stemBuffers: StemSeparationResult['stemBuffers'] = { mix: mixBuffer };
      const stemBlobs: NonNullable<StemSeparationResult['stemBlobs']> = {};
      const keys = Object.keys(payload.stems) as StemKey[];

      for (const k of keys) {
        const stemUrl = payload.stems[k];
        if (!stemUrl) continue;
        onProgress?.(`Downloading separated "${k}" stem…`);
        const sResp = await fetch(stemUrl, { headers });
        if (!sResp.ok) continue;
        const blob = await sResp.blob();
        const ab = await blob.arrayBuffer();
        stemBlobs[k] = blob;
        stemBuffers[k] = await ctx.decodeAudioData(ab.slice(0));
      }

      return {
        mode: 'demucs-api',
        message: `Separated ${Object.keys(stemBlobs).length} studio stems via backend API.`,
        stemBuffers,
        stemBlobs
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Backend unreachable';
      onProgress?.(`Backend unavailable (${reason}) — falling back to built-in EQ band-splitting.`);
    }
  }

  // Layer 2: Built-in Browser EQ Band-Splitting Fallback (works 100% offline immediately!)
  return {
    mode: 'eq-fallback',
    message:
      'Ready with built-in Web Audio EQ band isolation (Low/Mid/High). Connect a Demucs backend in Settings for AI stem separation.',
    stemBuffers: {
      mix: mixBuffer,
      drums: mixBuffer,
      bass: mixBuffer,
      strings: mixBuffer,
      other: mixBuffer,
      vocals: mixBuffer
    }
  };
}

/**
 * Helper to check if a configured Demucs server is alive.
 */
export async function pingStemBackend(endpoint: string): Promise<boolean> {
  if (!endpoint.trim()) return false;
  try {
    const resp = await fetch(`${endpoint.replace(/\/$/, '')}/health`, { method: 'GET' });
    return resp.ok;
  } catch {
    return false;
  }
}

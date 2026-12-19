# LiveStem Pad

Remixlive-style live performance loop & stem launcher **Progressive Web App (PWA)** built with **React**, **TypeScript**, **Tailwind CSS**, and **Vite** for worship and live keyboard musicians.

## Quick Start (Frontend PWA)

Requires **Node.js 18+**:

```bash
cd livestem-pad
npm install
npm run dev
```

Open the printed URL (e.g. `http://localhost:5173`) on Windows, macOS, Android, or iOS (via LAN IP on the same Wi-Fi). To build for offline production & install as a native PWA:

```bash
npm run build
npm run preview
```

## Key Features
- **Precision Web Audio Lookahead Scheduler (`src/engine/audioEngine.ts`)**: Sample-accurate scheduling using `AudioContext.currentTime` and `requestAnimationFrame` (zero `setTimeout` / `setInterval` audio triggers).
- **Phase-Locked Quantization**: `Off (Instant)`, `1/4 Beat`, `1 Bar`, `2 Bars`, `4 Bars`, plus Global **Tap Tempo**, **BPM +/-**, **Key / Transpose**, **Fade Out (2.2s)**, and **Panic Stop**.
- **Gapless Seamless Looping**: Micro-crossfaded loop boundaries eliminate clicks and pops on stage.
- **Built-in Worship Starter Pack (`src/engine/demoPack.ts`)**: Synthesized 5×5 pack in **G Major · 76 BPM** (*Intro*, *Verse*, *Chorus*, *Interlude*, *Outro* × *Beats*, *Bass*, *Strings/Pads*, *Interludes/Keys*, *FX/Outro*) for instant testing before uploading your own songs.
- **Remixlive Performance Grid (`src/components/PerformanceGrid.tsx`)**: Row **Scene Launch** buttons trigger an entire section together on the next quantized beat, or tap individual pads independently. Each pad has a circular SVG loop progress ring, flashing queued ring, solid playing glow, volume slider, **Mute / Solo**, and **Loop / One-Shot** toggle.
- **Visual Waveform Section Slicer (`src/components/WaveformSlicer.tsx`)**: Upload `.mp3` / `.wav` songs, auto-analyze BPM & key, mark start/end loop points (**click** to set Start, **Shift+click** to set End), audition loops, and save **Performance Presets** locally in **IndexedDB** (`src/engine/storage.ts`).
- **Two-Layer Stem Separation (`src/engine/stemSeparator.ts`)**:
  - **Built-in Offline Fallback**: Zero-latency Web Audio EQ band isolation (`Low` / `Mid` / `High` / `Bass-Cut`) works immediately with no backend.
  - **Optional AI Backend**: Connects to a Demucs/Spleeter/Lalal-compatible REST API when configured in **Settings**.
- **Stage Ready**: High-contrast dark **Stage Mode**, touch-bounce prevention, **Screen Wake Lock API** (`useWakeLock.ts`), desktop keyboard shortcuts (`1–5`, `Q–T`, `A–G`, `Z–B`, `Esc` Panic Stop), and **Web MIDI Learn** (`useMidiAndKeys.ts`).

## Connecting the Python Demucs Backend (Studio-Grade AI Stems)

```bash
cd backend-demucs
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8000
```

Then open **LiveStem Pad → Settings**:
1. Enter `http://localhost:8000` (or your LAN IP if using a tablet/phone on stage) in **Demucs / Spleeter API Endpoint**.
2. Click **Test** to verify `/health` responds `{"status": "ok"}`.
3. Click **Save Settings**. Any song uploaded in **Upload & Slice** will now split into real `drums.wav`, `bass.wav`, `other.wav` (keys/strings), and `vocals.wav` stems automatically!

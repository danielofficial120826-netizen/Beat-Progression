"""
LiveStem Pad — Optional Studio-Grade Python Demucs Backend Server
Run locally for AI separation into drums, bass, vocals, and other stems.
Matches the REST contract expected by src/engine/stemSeparator.ts.
"""
import os
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Dict

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

app = FastAPI(title="LiveStem Pad Demucs Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

STORAGE_DIR = Path(tempfile.gettempdir()) / "livestem_demucs_jobs"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)


@app.get("/health")
def health():
    return {"status": "ok", "engine": "demucs"}


@app.post("/separate")
async def separate(request: Request, file: UploadFile = File(...)):
    job_id = uuid.uuid4().hex[:10]
    job_dir = STORAGE_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename or "song.mp3").suffix or ".mp3"
    input_path = job_dir / f"input{ext}"
    out_dir = job_dir / "out"

    with input_path.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    # htdemucs outputs: drums.wav, bass.wav, other.wav, vocals.wav
    cmd = ["demucs", "-n", "htdemucs", "-o", str(out_dir), str(input_path)]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Demucs failed: {proc.stderr[-400:]}")

    stem_root = out_dir / "htdemucs" / input_path.stem
    if not stem_root.exists():
        raise HTTPException(status_code=500, detail="Demucs output folder not found.")

    base_url = str(request.base_url).rstrip("/")
    stems: Dict[str, str] = {}
    for stem_name, file_name in [
        ("drums", "drums.wav"),
        ("bass", "bass.wav"),
        ("other", "other.wav"),
        ("vocals", "vocals.wav"),
        ("strings", "other.wav"),  # map melodic/strings fallback to 'other' stem
    ]:
        if (stem_root / file_name).exists():
            stems[stem_name] = f"{base_url}/stems/{job_id}/{file_name}"

    return {"job_id": job_id, "stems": stems}


@app.get("/stems/{job_id}/{filename}")
def get_stem(job_id: str, filename: str):
    safe_name = os.path.basename(filename)
    path = STORAGE_DIR / job_id / "out" / "htdemucs" / "input" / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stem file not found.")
    return FileResponse(path, media_type="audio/wav", filename=safe_name)

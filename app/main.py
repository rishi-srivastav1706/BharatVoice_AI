import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.services.speech_to_text import transcribe_audio
from pathlib import Path

MAX_FILE_SIZE = 20 * 1024 * 1024  # 20 MB

app = FastAPI(
    title="BharatVoice AI",
    description="A multilingual Indian voice AI assistant",
    version="0.1.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {
        "project": "BharatVoice AI",
        "message": "Welcome to the BharatVoice AI",
        "status": "running"
    }

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "BharatVoice AI API"
    }

@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(
            status_code=400,
            detail="No filename provided."
        )

    file_extension = Path(file.filename).suffix.lower()

    allowed_extensions = {".wav", ".mp3", ".ogg", ".flac",".webm"}

    if file_extension not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio format."
        )
    
    temp_file = tempfile.NamedTemporaryFile(
        suffix=file_extension,
        delete=False
    )

    audio_path = temp_file.name
    temp_file.close()
    try:
        file_size = 0
        chunk_size = 1024 * 1024  # 1 MB

        with open(audio_path, "wb") as audio_file:
            while chunk := await file.read(chunk_size):
                file_size += len(chunk)

                if file_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Audio file exceeds the 20 MB limit."
                    )

                audio_file.write(chunk)

        try:
            result = transcribe_audio(audio_path)

        except RuntimeError:
            raise HTTPException(
                status_code=502,
                detail="Speech-to-text service is currently unavailable."
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail=str(exc)
            )
        
        return {
            "filename": file.filename,
            "transcript": result["transcript"],
            "language_code": result["language_code"]
        }

    finally:
        try:
            if os.path.exists(audio_path):
                os.remove(audio_path)
        finally:
            await file.close()
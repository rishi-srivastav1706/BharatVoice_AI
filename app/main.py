
import base64
import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import (
    APP_NAME,
    APP_VERSION,
    MAX_FILE_SIZE,
    CORS_ORIGINS,
    ALLOWED_AUDIO_EXTENSIONS,
)
from app.services.speech_to_text import transcribe_audio
from app.services.text_to_speech import generate_speech
from app.agents.response_agent import generate_response
from app.schemas.chat import ChatRequest


app = FastAPI(
    title=APP_NAME,
    description="A multilingual Indian voice AI assistant powered by Sarvam AI.",
    version=APP_VERSION,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {
        "project": APP_NAME,
        "message": "Welcome to BharatVoice AI",
        "status": "running",
        "version": APP_VERSION,
    }


@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": APP_NAME,
    }


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(
            status_code=400,
            detail="No filename provided.",
        )

    file_extension = Path(file.filename).suffix.lower()

    if file_extension not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio format.",
        )

    audio_path = None

    try:
        with tempfile.NamedTemporaryFile(
            suffix=file_extension,
            delete=False,
        ) as temp_file:
            audio_path = temp_file.name
            file_size = 0

            while chunk := await file.read(1024 * 1024):
                file_size += len(chunk)

                if file_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Audio file exceeds the configured size limit.",
                    )

                temp_file.write(chunk)

        if file_size == 0:
            raise HTTPException(
                status_code=400,
                detail="Uploaded audio file is empty.",
            )

        try:
            result = transcribe_audio(audio_path)

        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail=str(exc),
            ) from exc

        except (RuntimeError, FileNotFoundError) as exc:
            raise HTTPException(
                status_code=502,
                detail="Speech-to-text service is currently unavailable.",
            ) from exc

        return {
            "filename": file.filename,
            "transcript": result["transcript"],
            "language_code": result["language_code"],
        }

    finally:
        if audio_path and os.path.exists(audio_path):
            os.remove(audio_path)

        await file.close()


@app.post("/speak")
async def speak(
    text: str,
    language_code: str = "en-IN",
):
    try:
        audio_data = generate_speech(
            text=text,
            language_code=language_code,
        )

        return {
            "audio": base64.b64encode(audio_data).decode("utf-8"),
            "format": "wav",
        }

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=502,
            detail="Text-to-speech service is currently unavailable.",
        ) from exc


@app.post("/chat")
async def chat(request: ChatRequest):
    try:
        answer = generate_response(
            user_message=request.message,
            language_code=request.language_code,
            history=[
                message.model_dump()
                for message in request.history
            ],
        )

        audio_data = generate_speech(
            text=answer,
            language_code=request.language_code,
        )

        return {
            "response": answer,
            "audio": base64.b64encode(audio_data).decode("utf-8"),
            "format": "wav",
        }

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        print("CHAT ERROR:", repr(exc))
        print("ROOT CAUSE:", repr(exc.__cause__))

        raise HTTPException(
            status_code=502,
            detail="BharatVoice AI is temporarily unavailable.",
        ) from exc

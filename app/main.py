import base64
import logging
import os
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.agents.response_agent import generate_response
from app.config import (
    ALLOWED_AUDIO_EXTENSIONS,
    APP_NAME,
    APP_VERSION,
    CORS_ORIGINS,
    MAX_CHAT_HISTORY,
    MAX_FILE_SIZE,
    SUPPORTED_LANGUAGES,
)
from app.database.connection import get_db, init_db
from app.database.models import Conversation, ConversationMessage
from app.schemas.chat import ChatRequest
from app.services.speech_to_text import transcribe_audio
from app.services.text_to_speech import generate_speech

logger = logging.getLogger("bharatvoice")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=APP_NAME,
    description="A multilingual Indian voice AI assistant powered by Sarvam AI.",
    version=APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


def _get_or_create_conversation(
    db: Session,
    conversation_id: UUID | None,
    language_code: str,
) -> tuple[Conversation, list[dict[str, str]]]:
    if conversation_id:
        conversation = db.get(Conversation, str(conversation_id))
        if conversation is None:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        history = [
            {"role": message.role, "content": message.content}
            for message in (conversation.messages[-MAX_CHAT_HISTORY:] if MAX_CHAT_HISTORY else [])
        ]
        return conversation, history

    conversation = Conversation(
        id=str(uuid4()),
        language_code=language_code,
    )
    db.add(conversation)
    db.flush()
    return conversation, []


def _complete_chat_turn(
    *,
    db: Session,
    message: str,
    language_code: str,
    conversation_id: UUID | None,
    fallback_history: list[dict] | None = None,
) -> dict:
    conversation, stored_history = _get_or_create_conversation(
        db,
        conversation_id,
        language_code,
    )
    history = stored_history if conversation_id else (fallback_history or [])

    answer = generate_response(
        user_message=message,
        language_code=language_code,
        history=history,
    )
    audio_data = generate_speech(
        text=answer,
        language_code=language_code,
    )

    db.add_all([
        ConversationMessage(
            conversation_id=conversation.id,
            role="user",
            content=message,
            language_code=language_code,
        ),
        ConversationMessage(
            conversation_id=conversation.id,
            role="assistant",
            content=answer,
            language_code=language_code,
        ),
    ])
    conversation.language_code = language_code
    db.commit()

    return {
        "response": answer,
        "audio": base64.b64encode(audio_data).decode("utf-8"),
        "format": "wav",
        "conversation_id": conversation.id,
    }


async def _save_upload(file: UploadFile) -> tuple[str, str]:
    audio_path = None
    try:
        if not file.filename:
            raise HTTPException(status_code=400, detail="No filename provided.")

        file_extension = Path(file.filename).suffix.lower()
        if file_extension not in ALLOWED_AUDIO_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Unsupported audio format.")

        file_size = 0
        with tempfile.NamedTemporaryFile(
            suffix=file_extension,
            delete=False,
        ) as temp_file:
            audio_path = temp_file.name
            while chunk := await file.read(1024 * 1024):
                file_size += len(chunk)
                if file_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Audio file exceeds the configured size limit.",
                    )
                temp_file.write(chunk)

        if file_size == 0:
            raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
        return audio_path, file.filename
    except Exception:
        if audio_path and os.path.exists(audio_path):
            os.remove(audio_path)
        raise
    finally:
        await file.close()


def _remove_temp_file(audio_path: str | None) -> None:
    if audio_path and os.path.exists(audio_path):
        os.remove(audio_path)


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
    return {"status": "healthy", "service": APP_NAME}


@app.get("/ready")
async def readiness_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "ready", "database": "connected"}
    except Exception as exc:
        logger.exception("Readiness check failed")
        raise HTTPException(status_code=503, detail="Database unavailable.") from exc


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    audio_path = None
    try:
        audio_path, filename = await _save_upload(file)
        result = transcribe_audio(audio_path)
        return {
            "filename": filename,
            "transcript": result["transcript"],
            "language_code": result["language_code"],
        }
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (RuntimeError, FileNotFoundError) as exc:
        logger.exception("Speech-to-text request failed")
        raise HTTPException(
            status_code=502,
            detail="Speech-to-text service is currently unavailable.",
        ) from exc
    finally:
        _remove_temp_file(audio_path)


@app.post("/speak")
async def speak(text: str, language_code: str = "en-IN"):
    try:
        audio_data = generate_speech(text=text, language_code=language_code)
        return {
            "audio": base64.b64encode(audio_data).decode("utf-8"),
            "format": "wav",
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        logger.exception("Text-to-speech request failed")
        raise HTTPException(
            status_code=502,
            detail="Text-to-speech service is currently unavailable.",
        ) from exc


@app.post("/chat")
async def chat(
    request: ChatRequest,
    db: Session = Depends(get_db),
):
    try:
        return _complete_chat_turn(
            db=db,
            message=request.message,
            language_code=request.language_code,
            conversation_id=request.conversation_id,
            fallback_history=[
                message.model_dump()
                for message in request.history
            ],
        )
    except HTTPException:
        db.rollback()
        raise
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        db.rollback()
        logger.exception("Chat request failed")
        raise HTTPException(
            status_code=502,
            detail="BharatVoice AI is temporarily unavailable.",
        ) from exc
    except Exception as exc:
        db.rollback()
        logger.exception("Unexpected chat failure")
        raise HTTPException(status_code=500, detail="Unexpected server error.") from exc


@app.post("/voice-chat")
async def voice_chat(
    file: UploadFile = File(...),
    language_code: str = Form("en-IN"),
    conversation_id: UUID | None = Form(None),
    db: Session = Depends(get_db),
):
    if language_code not in SUPPORTED_LANGUAGES:
        await file.close()
        raise HTTPException(status_code=400, detail="Unsupported language code.")

    audio_path = None
    try:
        audio_path, _ = await _save_upload(file)
        transcription = transcribe_audio(audio_path)
        transcript = transcription["transcript"].strip()
        detected_language = transcription.get("language_code")
        response_language = (
            detected_language
            if detected_language in SUPPORTED_LANGUAGES
            else language_code
        )

        result = _complete_chat_turn(
            db=db,
            message=transcript,
            language_code=response_language,
            conversation_id=conversation_id,
        )
        return {
            **result,
            "transcript": transcript,
            "language_code": response_language,
        }
    except HTTPException:
        db.rollback()
        raise
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (RuntimeError, FileNotFoundError) as exc:
        db.rollback()
        logger.exception("Voice chat pipeline failed")
        raise HTTPException(
            status_code=502,
            detail="Voice chat is temporarily unavailable.",
        ) from exc
    except Exception as exc:
        db.rollback()
        logger.exception("Unexpected voice chat failure")
        raise HTTPException(status_code=500, detail="Unexpected server error.") from exc
    finally:
        _remove_temp_file(audio_path)


@app.get("/conversations/{conversation_id}")
async def get_conversation(
    conversation_id: UUID,
    db: Session = Depends(get_db),
):
    conversation = db.get(Conversation, str(conversation_id))
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    return {
        "conversation_id": conversation.id,
        "language_code": conversation.language_code,
        "messages": [
            {
                "role": message.role,
                "content": message.content,
                "language_code": message.language_code,
                "created_at": message.created_at.isoformat(),
            }
            for message in conversation.messages
        ],
    }


@app.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: UUID,
    db: Session = Depends(get_db),
):
    conversation = db.get(Conversation, str(conversation_id))
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    db.delete(conversation)
    db.commit()
    return {"status": "deleted", "conversation_id": str(conversation_id)}

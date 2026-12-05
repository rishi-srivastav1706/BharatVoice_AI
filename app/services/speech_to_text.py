
from pathlib import Path

from app.config import (
    SARVAM_STT_MODEL,
    ALLOWED_AUDIO_EXTENSIONS,
)
from app.services.sarvam_client import get_sarvam_client


def transcribe_audio(audio_path: str) -> dict:
    """
    Transcribe an audio file using Sarvam Speech-to-Text.
    """

    path = Path(audio_path)

    if not path.exists() or not path.is_file():
        raise FileNotFoundError(
            f"Audio file not found: {audio_path}"
        )

    file_extension = path.suffix.lower()

    if file_extension not in ALLOWED_AUDIO_EXTENSIONS:
        raise ValueError(
            f"Unsupported audio format: {file_extension}"
        )

    try:
        client = get_sarvam_client()

        with path.open("rb") as audio_file:
            response = client.speech_to_text.transcribe(
                file=audio_file,
                model=SARVAM_STT_MODEL,
                mode="transcribe",
            )

    except (FileNotFoundError, ValueError):
        raise

    except Exception as exc:
        raise RuntimeError(
            "Sarvam speech-to-text request failed."
        ) from exc

    transcript = getattr(response, "transcript", None)

    if not transcript or not transcript.strip():
        raise ValueError(
            "Sarvam returned an empty transcript."
        )

    return {
        "transcript": transcript.strip(),
        "language_code": getattr(
            response,
            "language_code",
            None,
        ),
    }

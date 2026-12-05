
import base64
import binascii

from app.config import (
    SARVAM_TTS_MODEL,
    SARVAM_TTS_SPEAKER,
    MAX_MESSAGE_LENGTH,
    SUPPORTED_LANGUAGES,
)
from app.services.sarvam_client import get_sarvam_client


MAX_TTS_TEXT_LENGTH = 2500


def generate_speech(
    text: str,
    language_code: str = "en-IN",
) -> bytes:
    """
    Generate speech from text using Sarvam Bulbul TTS.

    Returns decoded WAV audio bytes.
    """

    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    text = text.strip()

    if len(text) > MAX_TTS_TEXT_LENGTH:
        raise ValueError(
            f"Text exceeds the {MAX_TTS_TEXT_LENGTH}-character TTS limit."
        )

    if len(text) > MAX_MESSAGE_LENGTH:
        raise ValueError("Text exceeds the configured message limit.")

    if language_code not in SUPPORTED_LANGUAGES:
        raise ValueError(
            f"Unsupported language code: {language_code}"
        )

    try:
        client = get_sarvam_client()

        response = client.text_to_speech.convert(
            text=text,
            model=SARVAM_TTS_MODEL,
            language_code=language_code,
            speaker=SARVAM_TTS_SPEAKER,
            output_audio_codec="wav",
        )

    except Exception as exc:
        raise RuntimeError(
            "Sarvam text-to-speech request failed."
        ) from exc

    if not response.audios:
        raise RuntimeError(
            "Sarvam returned no audio data."
        )

    try:
        audio_data = base64.b64decode(
            response.audios[0],
            validate=True,
        )
    except (binascii.Error, ValueError) as exc:
        raise RuntimeError(
            "Sarvam returned invalid audio data."
        ) from exc

    if not audio_data:
        raise RuntimeError("Generated audio is empty.")

    return audio_data

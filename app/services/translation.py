
import re

from app.config import MAX_MESSAGE_LENGTH, SUPPORTED_LANGUAGES
from app.services.sarvam_client import get_sarvam_client


MAX_TRANSLATION_CHUNK_LENGTH = 1000
MAX_TRANSLATION_TEXT_LENGTH = 2500


def _split_text(text: str) -> list[str]:
    """Split text into chunks of at most 1,000 characters."""
    sentences = re.split(r"(?<=[.!?।])\s+", text.strip())
    chunks = []
    current = ""

    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue

        if len(sentence) <= MAX_TRANSLATION_CHUNK_LENGTH:
            candidate = f"{current} {sentence}".strip()

            if len(candidate) <= MAX_TRANSLATION_CHUNK_LENGTH:
                current = candidate
            else:
                if current:
                    chunks.append(current)
                current = sentence

            continue

        if current:
            chunks.append(current)
            current = ""

        for word in sentence.split():
            if len(word) > MAX_TRANSLATION_CHUNK_LENGTH:
                raise ValueError(
                    "A single word exceeds the translation limit."
                )

            candidate = f"{current} {word}".strip()

            if len(candidate) <= MAX_TRANSLATION_CHUNK_LENGTH:
                current = candidate
            else:
                if current:
                    chunks.append(current)
                current = word

    if current:
        chunks.append(current)

    return chunks


def translate_text(
    text: str,
    target_language_code: str,
    source_language_code: str = "auto",
) -> str:
    """Translate text into the requested supported Indian language."""

    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    text = text.strip()

    if len(text) > MAX_TRANSLATION_TEXT_LENGTH:
        raise ValueError(
            f"Text exceeds the {MAX_TRANSLATION_TEXT_LENGTH}-character translation limit."
        )

    if len(text) > MAX_MESSAGE_LENGTH:
        raise ValueError("Text exceeds the configured message limit.")

    if target_language_code not in SUPPORTED_LANGUAGES:
        raise ValueError(
            f"Unsupported target language: {target_language_code}"
        )

    if (
        source_language_code != "auto"
        and source_language_code not in SUPPORTED_LANGUAGES
    ):
        raise ValueError(
            f"Unsupported source language: {source_language_code}"
        )

    try:
        client = get_sarvam_client()
        chunks = _split_text(text)
        translated_chunks = []

        for chunk in chunks:
            response = client.text.translate(
                input=chunk,
                source_language_code=source_language_code,
                target_language_code=target_language_code,
                model="mayura:v1",
                mode="modern-colloquial",
                output_script="fully-native",
            )

            translated = response.translated_text

            if not translated or not translated.strip():
                raise RuntimeError(
                    "Sarvam returned an empty translation."
                )

            translated_chunks.append(translated.strip())

        return " ".join(translated_chunks)

    except ValueError:
        raise
    except Exception as exc:
        raise RuntimeError(
            "Sarvam text translation failed."
        ) from exc

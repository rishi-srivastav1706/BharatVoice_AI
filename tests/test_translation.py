
from types import SimpleNamespace

import pytest

import app.services.translation as translation


def test_translate_text_rejects_empty_input():
    with pytest.raises(ValueError, match="cannot be empty"):
        translation.translate_text("", "hi-IN")


def test_translate_text_rejects_whitespace_input():
    with pytest.raises(ValueError, match="cannot be empty"):
        translation.translate_text("   ", "hi-IN")


def test_translate_text_rejects_unsupported_target_language():
    with pytest.raises(ValueError, match="Unsupported target language"):
        translation.translate_text("Hello", "xx-IN")


def test_translate_text_rejects_unsupported_source_language():
    with pytest.raises(ValueError, match="Unsupported source language"):
        translation.translate_text(
            "Hello",
            target_language_code="hi-IN",
            source_language_code="xx-IN",
        )


def test_translate_text_rejects_oversized_input():
    oversized_text = "a" * (
        translation.MAX_TRANSLATION_TEXT_LENGTH + 1
    )

    with pytest.raises(ValueError, match="translation limit"):
        translation.translate_text(oversized_text, "hi-IN")


def test_translate_text_calls_sarvam_with_correct_parameters(monkeypatch):
    captured = {}

    def mock_translate(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(translated_text="नमस्ते")

    fake_client = SimpleNamespace(
        text=SimpleNamespace(translate=mock_translate)
    )

    monkeypatch.setattr(
        translation,
        "get_sarvam_client",
        lambda: fake_client,
    )

    result = translation.translate_text(
        text="  Hello  ",
        target_language_code="hi-IN",
    )

    assert result == "नमस्ते"
    assert captured == {
        "input": "Hello",
        "source_language_code": "auto",
        "target_language_code": "hi-IN",
        "model": "mayura:v1",
        "mode": "modern-colloquial",
        "output_script": "fully-native",
    }


def test_translate_text_supports_explicit_source_language(monkeypatch):
    captured = {}

    def mock_translate(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(translated_text="నమస్కారం")

    fake_client = SimpleNamespace(
        text=SimpleNamespace(translate=mock_translate)
    )

    monkeypatch.setattr(
        translation,
        "get_sarvam_client",
        lambda: fake_client,
    )

    result = translation.translate_text(
        text="Hello",
        source_language_code="en-IN",
        target_language_code="te-IN",
    )

    assert result == "నమస్కారం"
    assert captured["source_language_code"] == "en-IN"
    assert captured["target_language_code"] == "te-IN"


def test_translate_text_splits_long_input_into_valid_chunks(monkeypatch):
    captured_chunks = []

    def mock_translate(**kwargs):
        captured_chunks.append(kwargs["input"])
        return SimpleNamespace(
            translated_text=f"translated-{len(captured_chunks)}"
        )

    fake_client = SimpleNamespace(
        text=SimpleNamespace(translate=mock_translate)
    )

    monkeypatch.setattr(
        translation,
        "get_sarvam_client",
        lambda: fake_client,
    )

    long_text = "word " * 450

    result = translation.translate_text(
        text=long_text,
        target_language_code="hi-IN",
    )

    assert len(captured_chunks) > 1
    assert all(
        len(chunk) <= translation.MAX_TRANSLATION_CHUNK_LENGTH
        for chunk in captured_chunks
    )
    assert result == " ".join(
        f"translated-{index}"
        for index in range(1, len(captured_chunks) + 1)
    )


def test_translate_text_rejects_a_word_longer_than_chunk_limit():
    long_word = "a" * (
        translation.MAX_TRANSLATION_CHUNK_LENGTH + 1
    )

    with pytest.raises(ValueError, match="single word"):
        translation._split_text(long_word)


def test_translate_text_handles_sarvam_failure(monkeypatch):
    def mock_translate(**kwargs):
        raise RuntimeError("Sarvam unavailable")

    fake_client = SimpleNamespace(
        text=SimpleNamespace(translate=mock_translate)
    )

    monkeypatch.setattr(
        translation,
        "get_sarvam_client",
        lambda: fake_client,
    )

    with pytest.raises(RuntimeError, match="translation failed"):
        translation.translate_text("Hello", "hi-IN")


def test_translate_text_rejects_empty_translation(monkeypatch):
    def mock_translate(**kwargs):
        return SimpleNamespace(translated_text=" ")

    fake_client = SimpleNamespace(
        text=SimpleNamespace(translate=mock_translate)
    )

    monkeypatch.setattr(
        translation,
        "get_sarvam_client",
        lambda: fake_client,
    )

    with pytest.raises(RuntimeError, match="translation failed"):
        translation.translate_text("Hello", "hi-IN")

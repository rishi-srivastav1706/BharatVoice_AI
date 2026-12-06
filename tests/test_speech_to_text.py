from types import SimpleNamespace

import pytest

import app.services.speech_to_text as speech_to_text


def test_transcribe_audio_uses_sarvam_client(tmp_path, monkeypatch):
    audio_file = tmp_path / "sample.wav"
    audio_file.write_bytes(b"unit-test-audio")
    captured = {}

    def mock_transcribe(**kwargs):
        captured["model"] = kwargs["model"]
        captured["mode"] = kwargs["mode"]
        captured["content"] = kwargs["file"].read()
        return SimpleNamespace(transcript="Hello from BharatVoice", language_code="en-IN")

    fake_client = SimpleNamespace(
        speech_to_text=SimpleNamespace(transcribe=mock_transcribe)
    )
    monkeypatch.setattr(speech_to_text, "get_sarvam_client", lambda: fake_client)

    result = speech_to_text.transcribe_audio(str(audio_file))

    assert result["transcript"] == "Hello from BharatVoice"
    assert result["language_code"] == "en-IN"
    assert captured["mode"] == "transcribe"
    assert captured["content"] == b"unit-test-audio"


def test_transcribe_audio_rejects_unsupported_extension(tmp_path):
    audio_file = tmp_path / "sample.txt"
    audio_file.write_text("not audio")

    with pytest.raises(ValueError, match="Unsupported audio format"):
        speech_to_text.transcribe_audio(str(audio_file))

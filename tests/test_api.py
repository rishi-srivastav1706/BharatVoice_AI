
import base64

import pytest

import app.main as main
from app.config import MAX_FILE_SIZE


def test_root_endpoint(client):
    response = client.get("/")

    assert response.status_code == 200

    data = response.json()

    assert data["project"] == main.APP_NAME
    assert data["message"] == "Welcome to BharatVoice AI"
    assert data["status"] == "running"
    assert data["version"] == main.APP_VERSION


def test_health_endpoint(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": main.APP_NAME,
    }


def test_speak_success(client, monkeypatch):
    expected_audio = b"fake-wav-audio"

    def mock_generate_speech(text, language_code):
        assert text == "Namaste"
        assert language_code == "en-IN"
        return expected_audio

    monkeypatch.setattr(
        main,
        "generate_speech",
        mock_generate_speech,
    )

    response = client.post(
        "/speak",
        params={
            "text": "Namaste",
            "language_code": "en-IN",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["format"] == "wav"
    assert base64.b64decode(data["audio"]) == expected_audio


def test_speak_validation_error(client, monkeypatch):
    def mock_generate_speech(text, language_code):
        raise ValueError("Invalid speech input.")

    monkeypatch.setattr(
        main,
        "generate_speech",
        mock_generate_speech,
    )

    response = client.post(
        "/speak",
        params={"text": "Hello"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid speech input."


def test_speak_service_error(client, monkeypatch):
    def mock_generate_speech(text, language_code):
        raise RuntimeError("Sarvam unavailable.")

    monkeypatch.setattr(
        main,
        "generate_speech",
        mock_generate_speech,
    )

    response = client.post(
        "/speak",
        params={"text": "Hello"},
    )

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "Text-to-speech service is currently unavailable."
    )


def test_chat_success(client, monkeypatch):
    expected_answer = "Namaste! How can I help you?"
    expected_audio = b"fake-chat-audio"

    def mock_generate_response(
        user_message,
        language_code,
        history,
    ):
        assert user_message == "Hello"
        assert language_code == "en-IN"
        assert history == []
        return expected_answer

    def mock_generate_speech(text, language_code):
        assert text == expected_answer
        assert language_code == "en-IN"
        return expected_audio

    monkeypatch.setattr(
        main,
        "generate_response",
        mock_generate_response,
    )

    monkeypatch.setattr(
        main,
        "generate_speech",
        mock_generate_speech,
    )

    response = client.post(
        "/chat",
        json={
            "message": "Hello",
            "language_code": "en-IN",
            "history": [],
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["response"] == expected_answer
    assert data["format"] == "wav"
    assert base64.b64decode(data["audio"]) == expected_audio


def test_chat_passes_conversation_history(client, monkeypatch):
    captured = {}

    def mock_generate_response(
        user_message,
        language_code,
        history,
    ):
        captured["message"] = user_message
        captured["history"] = history
        return "I remember our conversation."

    monkeypatch.setattr(
        main,
        "generate_response",
        mock_generate_response,
    )

    monkeypatch.setattr(
        main,
        "generate_speech",
        lambda text, language_code: b"audio",
    )

    response = client.post(
        "/chat",
        json={
            "message": "What did I say?",
            "language_code": "en-IN",
            "history": [
                {
                    "role": "user",
                    "content": "My name is Bharat.",
                },
                {
                    "role": "assistant",
                    "content": "Nice to meet you!",
                },
            ],
        },
    )

    assert response.status_code == 200

    assert captured["message"] == "What did I say?"

    assert captured["history"] == [
        {
            "role": "user",
            "content": "My name is Bharat.",
        },
        {
            "role": "assistant",
            "content": "Nice to meet you!",
        },
    ]


def test_chat_validation_error(client, monkeypatch):
    def mock_generate_response(**kwargs):
        raise ValueError("Invalid chat request.")

    monkeypatch.setattr(
        main,
        "generate_response",
        mock_generate_response,
    )

    response = client.post(
        "/chat",
        json={"message": "Hello"},
    )

    # The default language is en-IN.
    monkeypatch.setattr(
        main,
        "generate_speech",
        lambda **kwargs: b"audio",
    )

    # The request above should succeed unless the response
    # generation mock raises ValueError.
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid chat request."


def test_chat_service_error(client, monkeypatch):
    def mock_generate_response(**kwargs):
        raise RuntimeError("Sarvam unavailable.")

    monkeypatch.setattr(
        main,
        "generate_response",
        mock_generate_response,
    )

    response = client.post(
        "/chat",
        json={"message": "Hello"},
    )

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "BharatVoice AI is temporarily unavailable."
    )


def test_chat_tts_service_error(client, monkeypatch):
    monkeypatch.setattr(
        main,
        "generate_response",
        lambda **kwargs: "Hello there!",
    )

    def mock_generate_speech(**kwargs):
        raise RuntimeError("TTS unavailable.")

    monkeypatch.setattr(
        main,
        "generate_speech",
        mock_generate_speech,
    )

    response = client.post(
        "/chat",
        json={"message": "Hello"},
    )

    assert response.status_code == 502


def test_transcribe_success(client, monkeypatch):
    expected_result = {
        "transcript": "Namaste BharatVoice",
        "language_code": "en-IN",
    }

    def mock_transcribe_audio(audio_path):
        with open(audio_path, "rb") as audio_file:
            assert audio_file.read() == b"fake-audio"

        return expected_result

    monkeypatch.setattr(
        main,
        "transcribe_audio",
        mock_transcribe_audio,
    )

    response = client.post(
        "/transcribe",
        files={
            "file": (
                "sample.wav",
                b"fake-audio",
                "audio/wav",
            )
        },
    )

    assert response.status_code == 200

    assert response.json() == {
        "filename": "sample.wav",
        "transcript": "Namaste BharatVoice",
        "language_code": "en-IN",
    }


def test_transcribe_unsupported_format(client):
    response = client.post(
        "/transcribe",
        files={
            "file": (
                "sample.txt",
                b"not audio",
                "text/plain",
            )
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Unsupported audio format."


def test_transcribe_empty_file(client):
    response = client.post(
        "/transcribe",
        files={
            "file": (
                "empty.wav",
                b"",
                "audio/wav",
            )
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == (
        "Uploaded audio file is empty."
    )


def test_transcribe_file_size_limit(client, monkeypatch):
    # Use a small limit so the test does not need a 20 MB upload.
    monkeypatch.setattr(main, "MAX_FILE_SIZE", 4)

    response = client.post(
        "/transcribe",
        files={
            "file": (
                "large.wav",
                b"12345",
                "audio/wav",
            )
        },
    )

    assert response.status_code == 413
    assert response.json()["detail"] == (
        "Audio file exceeds the configured size limit."
    )


def test_transcribe_validation_error(client, monkeypatch):
    def mock_transcribe_audio(audio_path):
        raise ValueError("Invalid audio data.")

    monkeypatch.setattr(
        main,
        "transcribe_audio",
        mock_transcribe_audio,
    )

    response = client.post(
        "/transcribe",
        files={
            "file": (
                "sample.wav",
                b"audio",
                "audio/wav",
            )
        },
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid audio data."


def test_transcribe_service_error(client, monkeypatch):
    def mock_transcribe_audio(audio_path):
        raise RuntimeError("Sarvam unavailable.")

    monkeypatch.setattr(
        main,
        "transcribe_audio",
        mock_transcribe_audio,
    )

    response = client.post(
        "/transcribe",
        files={
            "file": (
                "sample.wav",
                b"audio",
                "audio/wav",
            )
        },
    )

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "Speech-to-text service is currently unavailable."
    )


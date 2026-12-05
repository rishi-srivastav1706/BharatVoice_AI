
import pytest
from pydantic import ValidationError

from app.config import (
    MAX_MESSAGE_LENGTH,
    MAX_CHAT_HISTORY,
    SUPPORTED_LANGUAGES,
)
from app.schemas.chat import ChatMessage, ChatRequest


def test_valid_chat_request():
    request = ChatRequest(message="Hello")

    assert request.message == "Hello"
    assert request.language_code == "en-IN"
    assert request.history == []


def test_chat_message_trims_whitespace():
    message = ChatMessage(
        role="user",
        content="  Hello BharatVoice  ",
    )

    assert message.content == "Hello BharatVoice"


def test_chat_request_trims_whitespace():
    request = ChatRequest(
        message="  Hello  ",
    )

    assert request.message == "Hello"


def test_empty_chat_message_rejected():
    with pytest.raises(ValidationError):
        ChatMessage(
            role="user",
            content="   ",
        )


def test_empty_chat_request_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(
            message="   ",
        )


def test_invalid_message_role_rejected():
    with pytest.raises(ValidationError):
        ChatMessage(
            role="system",
            content="Hello",
        )


def test_invalid_language_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(
            message="Hello",
            language_code="invalid-language",
        )


@pytest.mark.parametrize(
    "language_code",
    sorted(SUPPORTED_LANGUAGES),
)
def test_supported_languages_accepted(language_code):
    request = ChatRequest(
        message="Hello",
        language_code=language_code,
    )

    assert request.language_code == language_code


def test_message_maximum_length():
    request = ChatRequest(
        message="a" * MAX_MESSAGE_LENGTH,
    )

    assert len(request.message) == MAX_MESSAGE_LENGTH


def test_message_exceeding_maximum_length_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(
            message="a" * (MAX_MESSAGE_LENGTH + 1),
        )


def test_history_maximum_length():
    history = [
        {
            "role": "user",
            "content": f"Message {index}",
        }
        for index in range(MAX_CHAT_HISTORY)
    ]

    request = ChatRequest(
        message="Hello",
        history=history,
    )

    assert len(request.history) == MAX_CHAT_HISTORY


def test_history_exceeding_maximum_length_rejected():
    history = [
        {
            "role": "user",
            "content": f"Message {index}",
        }
        for index in range(MAX_CHAT_HISTORY + 1)
    ]

    with pytest.raises(ValidationError):
        ChatRequest(
            message="Hello",
            history=history,
        )



from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.config import (
    MAX_MESSAGE_LENGTH,
    MAX_CHAT_HISTORY,
    SUPPORTED_LANGUAGES,
)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]

    content: str = Field(
        ...,
        min_length=1,
        max_length=MAX_MESSAGE_LENGTH,
    )

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Message content cannot be empty.")

        return value


class ChatRequest(BaseModel):
    message: str = Field(
        ...,
        min_length=1,
        max_length=MAX_MESSAGE_LENGTH,
    )

    language_code: str = "en-IN"

    history: list[ChatMessage] = Field(
        default_factory=list,
        max_length=MAX_CHAT_HISTORY,
    )

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Message cannot be empty.")

        return value

    @field_validator("language_code")
    @classmethod
    def validate_language_code(cls, value: str) -> str:
        if value not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language code: {value}"
            )

        return value

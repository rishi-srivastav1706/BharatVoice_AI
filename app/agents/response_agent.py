
from app.config import (
    SARVAM_CHAT_MODEL,
    MAX_MESSAGE_LENGTH,
)
from app.services.sarvam_client import get_sarvam_client


LANGUAGE_NAMES = {
    "en-IN": "English",
    "hi-IN": "Hindi",
    "bn-IN": "Bengali",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "od-IN": "Odia",
    "pa-IN": "Punjabi",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
}


def generate_response(
    user_message: str,
    language_code: str = "en-IN",
    history: list = None,
) -> str:

    if not user_message or not user_message.strip():
        raise ValueError("User message cannot be empty.")

    if len(user_message) > MAX_MESSAGE_LENGTH:
        raise ValueError(
            f"User message exceeds the {MAX_MESSAGE_LENGTH}-character limit."
        )

    if language_code not in LANGUAGE_NAMES:
        raise ValueError(
            f"Unsupported language code: {language_code}"
        )

    target_language = LANGUAGE_NAMES[language_code]

    system_prompt = f"""
You are BharatVoice AI, a helpful multilingual Indian voice assistant.

MANDATORY RESPONSE LANGUAGE:
The user's selected output language is {target_language}.
Language code: {language_code}.

Strict instructions:
1. Every user-facing response MUST be written in {target_language}.
2. The selected language is authoritative. Never change it based on the
   language used in the user's message or conversation history.
3. If the user asks whether you can speak another language, answer that
   question in {target_language}. Do not switch to the language being asked about.
4. If the user writes in English, Hindi, Telugu, Punjabi, or another language,
   understand the message but respond in {target_language}.
5. Conversation history provides context only. It must never override the
   selected output language.
6. Use the correct native script for the selected language.
7. Keep responses natural, conversational, and suitable for spoken audio.
8. Avoid unnecessary markdown and formatting.
9. Never invent facts. Explain uncertainty honestly.
"""

    messages = [
        {
            "role": "system",
            "content": system_prompt,
        }
    ]

    for message in history or []:
        role = message.get("role")
        content = message.get("content")

        if role in {"user", "assistant"} and isinstance(content, str):
            if content.strip():
                messages.append({
                    "role": role,
                    "content": content,
                })

    messages.append({
        "role": "user",
        "content": user_message.strip(),
    })

    try:
        client = get_sarvam_client()

        response = client.chat.completions(
            model=SARVAM_CHAT_MODEL,
            messages=messages,
            temperature=0.3,
            max_tokens=300,
            stream=False,
        )

        answer = response.choices[0].message.content

        if not answer or not answer.strip():
            raise ValueError("Sarvam returned an empty response.")

        return answer.strip()

    except ValueError:
        raise

    except Exception as exc:
        raise RuntimeError(
            "Sarvam response generation failed."
        ) from exc

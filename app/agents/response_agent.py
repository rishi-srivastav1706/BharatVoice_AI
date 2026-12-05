
from app.config import (
    SARVAM_CHAT_MODEL,
    MAX_MESSAGE_LENGTH,
)
from app.services.sarvam_client import get_sarvam_client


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

    system_prompt = f"""
You are BharatVoice AI, a helpful multilingual Indian voice assistant.

The user's preferred language is {language_code}.

Instructions:
1. Respond in the user's preferred language.
2. Keep responses natural and conversational.
3. Use simple language that is easy to understand when spoken aloud.
4. Avoid unnecessary formatting, markdown, and long explanations.
5. Be accurate. Never invent facts when uncertain.
"""

    messages = [{"role": "system", "content": system_prompt}]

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


import os

from dotenv import load_dotenv
from sarvamai import SarvamAI


load_dotenv()

api_key = os.getenv("SARVAM_API_KEY")

if not api_key:
    raise ValueError("SARVAM_API_KEY is missing from .env")


client = SarvamAI(
    api_subscription_key=api_key
)


def generate_response(
    user_message: str,
    language_code: str = "en-IN",
    history: list = None
):
    if not user_message or not user_message.strip():
        raise ValueError("User message cannot be empty.")

    if len(user_message) > 5000:
        raise ValueError("User message exceeds the 5000-character limit.")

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

    try:
        response = client.chat.completions(
            model="sarvam-105b-conversations",
            messages=[
                {
                    "role": "system",
                    "content": system_prompt
                },
                *[
                    {
                        "role": message["role"],
                        "content": message["content"]
                    }
                    for message in (history or [])
                ],
                {
                    "role": "user",
                    "content": user_message
                }
            ],
            temperature=0.3,
            max_tokens=300,
            stream=False
        )

        answer = response.choices[0].message.content

        if not answer or not answer.strip():
            raise ValueError("Sarvam returned an empty response.")

        return answer.strip()

    except Exception as exc:
        raise RuntimeError(
            "Sarvam response generation failed."
        ) from exc

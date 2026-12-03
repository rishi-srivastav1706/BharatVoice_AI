
import os
import base64

from dotenv import load_dotenv
from sarvamai import SarvamAI


load_dotenv()

api_key = os.getenv("SARVAM_API_KEY")

if not api_key:
    raise ValueError("SARVAM_API_KEY is missing from .env")

client = SarvamAI(
    api_subscription_key=api_key
)


def generate_speech(text: str, language_code: str = "en-IN"):

    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    if len(text) > 2500:
        raise ValueError("Text exceeds the 2500-character limit.")

    try:
        response = client.text_to_speech.convert(
            text=text,
            model="bulbul:v4-flash",
            language_code=language_code,
            speaker="simran_en_customer",
            output_audio_codec="wav"
        )

        if not response.audios:
            raise ValueError("Sarvam returned no audio.")

        audio_data = base64.b64decode(response.audios[0])

        return audio_data

    except Exception as exc:
        raise RuntimeError(
            "Sarvam text-to-speech request failed."
        ) from exc

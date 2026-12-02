import os
from dotenv import load_dotenv
from sarvamai import SarvamAI
from pathlib import Path


load_dotenv()

api_key = os.getenv("SARVAM_API_KEY")

if not api_key:
    raise ValueError("SARVAM_API_KEY is missing from .env")

client = SarvamAI(
    api_subscription_key=api_key
)

def transcribe_audio(audio_path: str):
    if not os.path.exists(audio_path):
        raise FileNotFoundError(
            f"Audio file not found: {audio_path}"
        )
    allowed_extensions = {".wav", ".mp3", ".ogg", ".flac", ".webm"}

    file_extension = Path(audio_path).suffix.lower()

    if file_extension not in allowed_extensions:
        raise ValueError(
            f"Unsupported audio format: {file_extension}"
        )
    with open(audio_path, "rb") as audio_file:
        try:
            response = client.speech_to_text.transcribe(
                file=audio_file,
                model="saaras:v4",
                mode="transcribe"
            )
        except Exception as exc:
            raise RuntimeError(
                "Sarvam speech-to-text request failed."
            ) from exc

        
    if not response.transcript:
        raise ValueError("Sarvam returned an empty transcript.")

    return {
        "transcript": response.transcript,
        "language_code": response.language_code
    }
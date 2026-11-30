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

audio_path = "audio_samples/test_audio.ogg"

with open(audio_path, "rb") as audio_file:
    response = client.speech_to_text.transcribe(
        file=audio_file,
        model="saaras:v4",
        mode="transcribe"
    )

print("Transcription:", response.transcript)
print("Detected language:", response.language_code)
import os

from dotenv import load_dotenv

load_dotenv()


def get_env(key: str, default: str = "") -> str:
    return os.getenv(key, default).strip()


def get_int_env(key: str, default: int) -> int:
    value = get_env(key, str(default))
    try:
        return int(value)
    except ValueError as exc:
        raise ValueError(
            f"Environment variable {key} must be an integer."
        ) from exc


APP_NAME = get_env("APP_NAME", "BharatVoice AI")
APP_VERSION = get_env("APP_VERSION", "1.0.0")
APP_ENV = get_env("APP_ENV", "development").lower()

if APP_ENV not in {"development", "testing", "production"}:
    raise ValueError("APP_ENV must be development, testing, or production.")

SARVAM_API_KEY = get_env("SARVAM_API_KEY")
SARVAM_CHAT_MODEL = get_env("SARVAM_CHAT_MODEL", "sarvam-105b-conversations")
SARVAM_STT_MODEL = get_env("SARVAM_STT_MODEL", "saaras:v4")
SARVAM_TTS_MODEL = get_env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
SARVAM_TTS_SPEAKER = get_env("SARVAM_TTS_SPEAKER", "simran_en_customer")

MAX_FILE_SIZE = get_int_env("MAX_FILE_SIZE", 20 * 1024 * 1024)
MAX_MESSAGE_LENGTH = get_int_env("MAX_MESSAGE_LENGTH", 5000)
MAX_CHAT_HISTORY = get_int_env("MAX_CHAT_HISTORY", 20)

if MAX_FILE_SIZE <= 0:
    raise ValueError("MAX_FILE_SIZE must be greater than zero.")
if MAX_MESSAGE_LENGTH <= 0:
    raise ValueError("MAX_MESSAGE_LENGTH must be greater than zero.")
if MAX_CHAT_HISTORY < 0:
    raise ValueError("MAX_CHAT_HISTORY cannot be negative.")

CORS_ORIGINS = [
    origin.strip()
    for origin in get_env(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

DATABASE_URL = get_env("DATABASE_URL", "sqlite:///./bharatvoice.db")
if APP_ENV == "production" and DATABASE_URL.startswith("sqlite"):
    raise ValueError("Production must use PostgreSQL. Set DATABASE_URL.")

SUPPORTED_LANGUAGES = {
    "en-IN", "hi-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN",
    "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
}

ALLOWED_AUDIO_EXTENSIONS = {
    ".wav", ".mp3", ".ogg", ".flac", ".webm", ".m4a", ".aac",
}

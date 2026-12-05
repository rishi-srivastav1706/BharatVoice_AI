
from functools import lru_cache

from sarvamai import SarvamAI

from app.config import SARVAM_API_KEY


@lru_cache(maxsize=1)
def get_sarvam_client() -> SarvamAI:
    """
    Return a single reusable Sarvam AI client.

    The client is initialized only when first requested.
    """
    if not SARVAM_API_KEY:
        raise RuntimeError(
            "SARVAM_API_KEY is missing. Add it to your .env file."
        )

    return SarvamAI(
        api_subscription_key=SARVAM_API_KEY
    )

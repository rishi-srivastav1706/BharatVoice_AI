import os
from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv()

api_key = os.getenv("SARVAM_API_KEY")

if not api_key:
    raise ValueError("SARVAM_API_KEY is missing!")

client = SarvamAI(
    api_subscription_key=api_key
)

print("SarvamAI client initialized successfully.")
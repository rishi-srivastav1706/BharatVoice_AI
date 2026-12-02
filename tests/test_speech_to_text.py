from app.services.speech_to_text import transcribe_audio


audio_path = "audio_samples/test_audio.ogg"

result = transcribe_audio(audio_path)

print("Transcription:", result["transcript"])
print("Detected language:", result["language_code"])
from fastapi import FastAPI

app = FastAPI(
    title="BharatVoice AI",
    description="A multilingual Indian voice AI assistant",
    version="0.1.0"
)

@app.get("/")
async def root():
    return {
        "project": "BharatVoice AI",
        "message": "Welcome to the BharatVoice AI",
        "status": "running"
    }

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "BharatVoice AI API"
    }
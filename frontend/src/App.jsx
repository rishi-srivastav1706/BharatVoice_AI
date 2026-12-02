import { useState } from 'react'
import './App.css'


function App() {
  const [audioFile, setAudioFile] = useState(null)
  const [transcript, setTranscript] = useState('')
  const [language, setLanguage] = useState('')
  const [isLoading, setIsLoading] = useState(false)


  const handleTranscribe = async () => {
    if (!audioFile) {
      alert('Please select an audio file first.')
      return
    }

    const formData = new FormData()
    formData.append('file', audioFile)

    setIsLoading(true)
    try {
      const response = await fetch('http://127.0.0.1:8000/transcribe', {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Transcription failed.')
      }

      setTranscript(data.transcript)
      setLanguage(data.language_code)

    } catch (error) {
      console.error('Transcription error:', error)
      alert(error.message)
      }finally{
        setIsLoading(false)
      }
    }



  return (
    <div className="app">
      <header>
        <h1>BharatVoice AI</h1>
        <p>Your multilingual Indian voice assistant</p>
      </header>

      <main>
        <section className="upload-section">
          <h2>Speech to Text</h2>
          <p>Upload an audio file to convert speech into text.</p>

          <div className="file-upload">
            <input
              type="file"
              accept=".wav,.mp3,.ogg,.flac"
              disabled={isLoading}
              onChange={(event) => {
                setAudioFile(event.target.files[0])
                setTranscript('') 
                setLanguage('')
              }}
            />
            {audioFile && (
              <p>Selected file: {audioFile.name}</p>
            )}
            <button 
              type="button" 
              onClick={handleTranscribe}
            >
              {isLoading ? 'Transcribing...' : 'Transcribe Audio'}
            </button>
            {isLoading && (
              <p className="loading-message">
                Processing your audio. Please wait...
              </p>
            )}
          </div>
          <div className="result-section">
            <h2>Transcription Result</h2>

            {transcript && (
              <p>{transcript}</p>
            )}

            {language && (
              <p>Detected Language: {language}</p>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
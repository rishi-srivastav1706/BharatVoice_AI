import { useEffect, useRef, useState } from 'react'
import './App.css'


function App() {
  const [audioFile, setAudioFile] = useState(null)
  const [transcript, setTranscript] = useState('')
  const [language, setLanguage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)

  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const streamRef = useRef(null)
  const timerRef = useRef(null)
  const recordingStartTimeRef = useRef(null)

  useEffect(() => {
    return () => {
      // Stop the active recording
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        mediaRecorderRef.current.onstop = null
        mediaRecorderRef.current.stop()
      }

      // Stop the timer
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }

      // Release microphone resources
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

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
  
  const handleStartRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.')
      }

      const mimeType = 'audio/webm;codecs=opus'

      if (!MediaRecorder.isTypeSupported(mimeType)) {
        throw new Error('WebM audio recording is not supported.')
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })

      streamRef.current = stream
      audioChunksRef.current = []

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType,
      })

      mediaRecorderRef.current = mediaRecorder

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      setRecordingTime(0)
      recordingStartTimeRef.current = Date.now()

      mediaRecorder.start()

      setIsRecording(true)

      timerRef.current = setInterval(() => {
        const elapsedTime = Math.floor(
          (Date.now() - recordingStartTimeRef.current) / 1000
        )
        setRecordingTime((previousTime) => previousTime + 1)
      }, 1000)

    } catch (error) {
      console.error('Recording error:', error)

      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null

      alert(error.message || 'Unable to access microphone.')
    }
  }


  const handleStopRecording = () => {
    const mediaRecorder = mediaRecorderRef.current

    if (!mediaRecorder || mediaRecorder.state !== 'recording') {
      return
    }

    mediaRecorder.onstop = () => {
      const audioBlob = new Blob(audioChunksRef.current, {
        type: 'audio/webm',
      })

      const recordedFile = new File(
        [audioBlob],
        `recording-${Date.now()}.webm`,
        { type: 'audio/webm' }
      )

      setAudioFile(recordedFile)
      setTranscript('')
      setLanguage('')

      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      mediaRecorderRef.current = null
      audioChunksRef.current = []
    }

    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }

    mediaRecorder.stop()
    setIsRecording(false)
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

            <div className="recording-controls">
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={isRecording || isLoading}
              >
                Start Recording
              </button>

              <button
                type="button"
                onClick={handleStopRecording}
                disabled={!isRecording || isLoading}
              >
                Stop Recording
              </button>
            </div>

            {isRecording && (
              <p className="loading-message">
                Recording in progress: {String(Math.floor(recordingTime / 60)).padStart(2, '0')}:
                {String(recordingTime % 60).padStart(2, '0')}
                <br />
                Speak into your microphone...
              </p>
            )}

            <input
              type="file"
              accept=".wav,.mp3,.ogg,.flac,.webm"
              disabled={isLoading || isRecording}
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
              disabled={!audioFile || isLoading || isRecording}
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
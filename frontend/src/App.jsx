import { useEffect, useRef, useState } from 'react'
import './App.css'


function App() {
  const [audioFile, setAudioFile] = useState(null)
  const [transcript, setTranscript] = useState('')
  const [language, setLanguage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const [ttsText, setTtsText] = useState('')
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [ttsError, setTtsError] = useState('')
  const [audioUrl, setAudioUrl] = useState('')
  const [chatMessage, setChatMessage] = useState('')
  const [chatHistory, setChatHistory] = useState([])
  const [isChatLoading, setIsChatLoading] = useState(false)
  const [chatError, setChatError] = useState('')
  const [isVoiceChatLoading, setIsVoiceChatLoading] = useState(false)
  const [voiceMessageFile, setVoiceMessageFile] = useState(null)
  const [isVoiceRecording, setIsVoiceRecording] = useState(false)


  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const streamRef = useRef(null)
  const timerRef = useRef(null)
  const recordingStartTimeRef = useRef(null)

  const voiceRecorderRef = useRef(null)
  const voiceChunksRef = useRef([])
  const voiceStreamRef = useRef(null)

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
      if (
        voiceRecorderRef.current &&
        voiceRecorderRef.current.state !== 'inactive'
      ) {
        voiceRecorderRef.current.onstop = null
        voiceRecorderRef.current.stop()
      }

      voiceStreamRef.current?.getTracks().forEach((track) => track.stop())
      
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl)
      }
    }
  }, [])

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl)
      }
    }
  }, [audioUrl])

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

  const handleSpeak = async () => {
    if (!ttsText.trim()) {
      setTtsError('Please enter some text first.')
      return
    }

    setIsSpeaking(true)
    setTtsError('')

    try {
      const params = new URLSearchParams({
        text: ttsText,
        language_code: 'en-IN',
      })

      const response = await fetch(
        `http://127.0.0.1:8000/speak?${params.toString()}`,
        {
          method: 'POST',
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Speech generation failed.')
      }

      const binaryString = atob(data.audio)
      const bytes = new Uint8Array(binaryString.length)

      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i)
      }

      const audioBlob = new Blob([bytes], {
        type: 'audio/wav',
      })

      const newAudioUrl = URL.createObjectURL(audioBlob)

      setAudioUrl((previousUrl) => {
        if (previousUrl) {
          URL.revokeObjectURL(previousUrl)
        }
        return newAudioUrl
      })

      const audio = new Audio(newAudioUrl)
      await audio.play()

    } catch (error) {
      console.error('Text-to-speech error:', error)
      setTtsError(error.message || 'Unable to generate speech.')
    } finally {
      setIsSpeaking(false)
    }
  }


  const handleChat = async () => {
    if (!chatMessage.trim() || isChatLoading) {
      return
    }

    const userMessage = chatMessage.trim()

    setChatMessage('')
    setChatError('')
    setIsChatLoading(true)

    setChatHistory((previous) => [
      ...previous,
      { role: 'user', content: userMessage },
    ])

    try {
      const response = await fetch('http://127.0.0.1:8000/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessage,
          language_code: 'en-IN',
          history: chatHistory.slice(-20),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Chat request failed.')
      }

      setChatHistory((previous) => [
        ...previous,
        { role: 'assistant', content: data.response },
      ])

      const binaryString = atob(data.audio)
      const bytes = new Uint8Array(binaryString.length)

      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i)
      }

      const audioBlob = new Blob([bytes], {
        type: 'audio/wav',
      })

      const audioUrl = URL.createObjectURL(audioBlob)
      const audio = new Audio(audioUrl)

      audio.onended = () => URL.revokeObjectURL(audioUrl)
      audio.onerror = () => URL.revokeObjectURL(audioUrl)

      await audio.play()

    } catch (error) {
      console.error('Chat error:', error)
      setChatError(error.message || 'Unable to process your message.')
    } finally {
      setIsChatLoading(false)
    }
  }



  const handleVoiceChat = async () => {
    if (!voiceMessageFile || isVoiceChatLoading || isChatLoading) {
      return
    }

    setIsVoiceChatLoading(true)
    setChatError('')

    try {
      const formData = new FormData()
      formData.append('file', voiceMessageFile)

      const transcriptionResponse = await fetch(
        'http://127.0.0.1:8000/transcribe',
        {
          method: 'POST',
          body: formData,
        }
      )

      const transcriptionData = await transcriptionResponse.json()

      if (!transcriptionResponse.ok) {
        throw new Error(
          transcriptionData.detail || 'Transcription failed.'
        )
      }

      const userMessage = transcriptionData.transcript

      setTranscript(userMessage)
      setLanguage(transcriptionData.language_code || '')

      setChatHistory((previous) => [
        ...previous,
        { role: 'user', content: userMessage },
      ])

      const chatResponse = await fetch(
        'http://127.0.0.1:8000/chat',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: userMessage,
            language_code: 'en-IN',
            history: chatHistory.slice(-20),
          }),
        }
      )

      const chatData = await chatResponse.json()

      if (!chatResponse.ok) {
        throw new Error(
          chatData.detail || 'Response generation failed.'
        )
      }

      setChatHistory((previous) => [
        ...previous,
        { role: 'assistant', content: chatData.response },
      ])

      const binaryString = atob(chatData.audio)
      const bytes = new Uint8Array(binaryString.length)

      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i)
      }

      const audioBlob = new Blob([bytes], {
        type: 'audio/wav',
      })

      const audioUrl = URL.createObjectURL(audioBlob)
      const audio = new Audio(audioUrl)

      audio.onended = () => URL.revokeObjectURL(audioUrl)
      audio.onerror = () => URL.revokeObjectURL(audioUrl)

      await audio.play()

      setVoiceMessageFile(null)

    } catch (error) {
      console.error('Voice chat error:', error)
      setChatError(
        error.message || 'Unable to process your voice message.'
      )
    } finally {
      setIsVoiceChatLoading(false)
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


  const handleStartVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })

      voiceStreamRef.current = stream
      voiceChunksRef.current = []

      const recorder = new MediaRecorder(stream)
      voiceRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          voiceChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = () => {
        const audioBlob = new Blob(voiceChunksRef.current, {
          type: recorder.mimeType,
        })

        const file = new File(
          [audioBlob],
          `voice-message-${Date.now()}.webm`,
          { type: recorder.mimeType }
        )

        setVoiceMessageFile(file)

        voiceStreamRef.current?.getTracks().forEach((track) => track.stop())
        voiceStreamRef.current = null
      }

      recorder.start()
      setIsVoiceRecording(true)
    } catch (error) {
      console.error('Voice recording error:', error)
      setChatError('Unable to access your microphone.')
    }
  }


  const handleStopVoiceRecording = () => {
    const recorder = voiceRecorderRef.current

    if (!recorder || recorder.state !== 'recording') {
      return
    }

    recorder.stop()
    setIsVoiceRecording(false)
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
      console.log('Recorded file:', recordedFile)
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
        <section className="tts-section">
          <h2>Text to Speech</h2>
          <p>Enter text and let BharatVoice AI speak it aloud.</p>

          <textarea
            placeholder="Type something you want BharatVoice AI to say..."
            value={ttsText}
            onChange={(event) => setTtsText(event.target.value)}
            disabled={isSpeaking}
            rows={5}
          />

          <button
            type="button"
            onClick={handleSpeak}
            disabled={isSpeaking || !ttsText.trim()}
          >
            {isSpeaking ? 'Generating Speech...' : 'Speak'}
          </button>

          {isSpeaking && (
            <p className="loading-message">
              Generating your audio. Please wait...
            </p>
          )}

          {ttsError && (
            <p className="error-message">{ttsError}</p>
          )}

          {audioUrl && (
            <audio controls src={audioUrl} />
          )}
        </section>

        <section className="chat-section">
          <h2>Talk to BharatVoice AI</h2>
          <p>Ask anything and BharatVoice will respond with voice.</p>

          <div className="chat-messages">
            {chatHistory.map((message, index) => (
              <div
                key={index}
                className={`chat-message ${message.role}`}
              >
                <strong>
                  {message.role === 'user' ? 'You' : 'BharatVoice AI'}
                </strong>

                <p>{message.content}</p>
              </div>
            ))}

            {isChatLoading && (
              <p className="loading-message">
                BharatVoice is thinking...
              </p>
            )}
          </div>

          <div className="chat-input-area">
            <textarea
              rows={3}
              placeholder="Type your message here..."
              value={chatMessage}
              onChange={(event) => setChatMessage(event.target.value)}
              disabled={isChatLoading}
            />
            <p>
              {audioFile ? `Audio ready: ${audioFile.name}` : 'No audio file selected'}
            </p>
            <button
              type="button"
              onClick={handleStartVoiceRecording}
              disabled={isVoiceChatLoading || isChatLoading || voiceRecorderRef.current?.state === 'recording'}
            >
              Start Voice Recording
            </button>

            <button
              type="button"
              onClick={handleStopVoiceRecording}
              disabled={voiceRecorderRef.current?.state !== 'recording'}
            >
              Stop Voice Recording
            </button>
            <button
              type="button"
              onClick={handleVoiceChat}
              disabled={!voiceMessageFile || isVoiceChatLoading || isChatLoading}
            >
              {isVoiceChatLoading ? 'Processing Voice...' : 'Send Voice Message'}
            </button>
            <button
              type="button"
              onClick={handleChat}
              disabled={isChatLoading || !chatMessage.trim()}
            >
              {isChatLoading ? 'Thinking...' : 'Send Message'}
            </button>
          </div>

          {chatError && (
            <p className="error-message">{chatError}</p>
          )}
        </section>

      </main>
    </div>
  )
}

export default App
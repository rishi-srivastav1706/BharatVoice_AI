
import { useEffect, useRef, useState } from 'react'
import './App.css'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

function getMicrophoneError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Allow microphone access in your browser settings and try again.'
  }

  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') {
    return 'No microphone was found. Connect a microphone and try again.'
  }

  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') {
    return 'Your microphone is being used by another application or is unavailable.'
  }

  if (error?.name === 'SecurityError') {
    return 'Microphone access requires a secure connection. Use localhost or HTTPS.'
  }

  return error?.message || 'Unable to access your microphone.'
}

function getSupportedRecordingMimeType() {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Audio recording is not supported in this browser.')
  }

  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ]

  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || ''
}

function getAudioExtension(mimeType) {
  if (mimeType.includes('mp4')) return 'm4a'
  if (mimeType.includes('ogg')) return 'ogg'
  if (mimeType.includes('wav')) return 'wav'
  return 'webm'
}

function base64ToAudioBlob(base64Audio, mimeType = 'audio/wav') {
  const binaryString = atob(base64Audio)
  const bytes = new Uint8Array(binaryString.length)

  for (let index = 0; index < binaryString.length; index += 1) {
    bytes[index] = binaryString.charCodeAt(index)
  }

  return new Blob([bytes], { type: mimeType })
}

function formatTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0')
  const seconds = String(totalSeconds % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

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
  const [selectedLanguage, setSelectedLanguage] = useState('en-IN')
  const [conversationId, setConversationId] = useState(
    () => window.localStorage.getItem('bharatvoice.conversationId') || ''
  )
  const [chatHistory, setChatHistory] = useState([])
  const [isChatLoading, setIsChatLoading] = useState(false)
  const [chatError, setChatError] = useState('')

  const [isVoiceChatLoading, setIsVoiceChatLoading] = useState(false)
  const [isVoiceRecording, setIsVoiceRecording] = useState(false)
  const [voiceRecordingTime, setVoiceRecordingTime] = useState(0)

  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const streamRef = useRef(null)
  const timerRef = useRef(null)
  const recordingStartTimeRef = useRef(null)

  const voiceRecorderRef = useRef(null)
  const voiceChunksRef = useRef([])
  const voiceStreamRef = useRef(null)
  const voiceTimerRef = useRef(null)
  const voiceRecordingStartTimeRef = useRef(null)
  const initialConversationIdRef = useRef(conversationId)

  const stopTimer = (timerRef) => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const stopMicrophoneStream = (streamRefToStop) => {
    streamRefToStop.current?.getTracks().forEach((track) => track.stop())
    streamRefToStop.current = null
  }

  useEffect(() => {
    return () => {
      stopTimer(timerRef)
      stopTimer(voiceTimerRef)

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null
        mediaRecorderRef.current.stop()
      }

      if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
        voiceRecorderRef.current.onstop = null
        voiceRecorderRef.current.stop()
      }

      stopMicrophoneStream(streamRef)
      stopMicrophoneStream(voiceStreamRef)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    }
  }, [audioUrl])

  useEffect(() => {
    if (conversationId) {
      window.localStorage.setItem('bharatvoice.conversationId', conversationId)
    } else {
      window.localStorage.removeItem('bharatvoice.conversationId')
    }
  }, [conversationId])

  useEffect(() => {
    const savedConversationId = initialConversationIdRef.current
    if (!savedConversationId) return undefined

    let cancelled = false
    fetch(`${API_BASE_URL}/conversations/${savedConversationId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('Saved conversation could not be loaded.')
        return response.json()
      })
      .then((data) => {
        if (!cancelled) {
          setChatHistory(data.messages || [])
          if (data.language_code) setSelectedLanguage(data.language_code)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConversationId('')
          setChatHistory([])
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const handleNewChat = async () => {
    const previousConversationId = conversationId
    setConversationId('')
    setChatHistory([])
    setChatMessage('')
    setChatError('')
    if (previousConversationId) {
      try {
        await fetch(`${API_BASE_URL}/conversations/${previousConversationId}`, {
          method: 'DELETE',
        })
      } catch (error) {
        console.error('Unable to delete previous conversation:', error)
      }
    }
  }

  const handleTranscribe = async () => {
    if (!audioFile || isLoading) return

    const formData = new FormData()
    formData.append('file', audioFile)

    setIsLoading(true)
    setTranscript('')
    setLanguage('')

    try {
      const response = await fetch(`${API_BASE_URL}/transcribe`, {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()

      if (!response.ok) throw new Error(data.detail || 'Transcription failed.')

      setTranscript(data.transcript || '')
      setLanguage(data.language_code || '')
    } catch (error) {
      console.error('Transcription error:', error)
      alert(error.message || 'Unable to transcribe your audio.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleSpeak = async () => {
    if (!ttsText.trim() || isSpeaking) {
      setTtsError('Please enter some text first.')
      return
    }

    setIsSpeaking(true)
    setTtsError('')

    try {
      const params = new URLSearchParams({
        text: ttsText.trim(),
        language_code: selectedLanguage,
      })

      const response = await fetch(
        `${API_BASE_URL}/speak?${params.toString()}`,
        { method: 'POST' }
      )

      const data = await response.json()

      if (!response.ok) throw new Error(data.detail || 'Speech generation failed.')

      const audioBlob = base64ToAudioBlob(data.audio)
      const newAudioUrl = URL.createObjectURL(audioBlob)

      setAudioUrl(newAudioUrl)

      const audio = new Audio(newAudioUrl)
      await audio.play()
    } catch (error) {
      console.error('Text-to-speech error:', error)
      setTtsError(error.message || 'Unable to generate speech.')
    } finally {
      setIsSpeaking(false)
    }
  }

  const playResponseAudio = async (base64Audio) => {
    const audioBlob = base64ToAudioBlob(base64Audio)
    const responseAudioUrl = URL.createObjectURL(audioBlob)
    const audio = new Audio(responseAudioUrl)

    audio.onended = () => URL.revokeObjectURL(responseAudioUrl)
    audio.onerror = () => URL.revokeObjectURL(responseAudioUrl)

    try {
      await audio.play()
    } catch (error) {
      URL.revokeObjectURL(responseAudioUrl)
      throw error
    }
  }

  const handleChat = async () => {
    const userMessage = chatMessage.trim()

    if (!userMessage || isChatLoading || isVoiceChatLoading || isVoiceRecording) {
      return
    }

    const previousHistory = chatHistory.slice(-20)

    setChatMessage('')
    setChatError('')
    setIsChatLoading(true)

    setChatHistory((previous) => [
      ...previous,
      { role: 'user', content: userMessage },
    ])

    try {
      const response = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessage,
          language_code: selectedLanguage,
          history: previousHistory,
          conversation_id: conversationId || null,
        }),
      })

      const data = await response.json()

      if (!response.ok) throw new Error(data.detail || 'Chat request failed.')

      if (data.conversation_id) setConversationId(data.conversation_id)
      setChatHistory((previous) => [
        ...previous,
        { role: 'assistant', content: data.response },
      ])

      await playResponseAudio(data.audio)
    } catch (error) {
      console.error('Chat error:', error)
      setChatError(error.message || 'Unable to process your message.')
    } finally {
      setIsChatLoading(false)
    }
  }

  const handleVoiceChat = async (recordedFile) => {
    if (!recordedFile || isVoiceChatLoading || isChatLoading) return

    setIsVoiceChatLoading(true)
    setChatError('')

    try {
      const formData = new FormData()
      formData.append('file', recordedFile)
      formData.append('language_code', selectedLanguage)
      if (conversationId) formData.append('conversation_id', conversationId)

      const response = await fetch(`${API_BASE_URL}/voice-chat`, {
        method: 'POST',
        body: formData,
      })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Voice chat request failed.')
      }

      setTranscript(data.transcript || '')
      setLanguage(data.language_code || '')
      if (data.conversation_id) setConversationId(data.conversation_id)

      setChatHistory((previous) => [
        ...previous,
        { role: 'user', content: data.transcript },
        { role: 'assistant', content: data.response },
      ])

      await playResponseAudio(data.audio)
    } catch (error) {
      console.error('Voice chat error:', error)
      setChatError(error.message || 'Unable to process your voice message.')
    } finally {
      setIsVoiceChatLoading(false)
    }
  }

  const handleStartRecording = async () => {
    if (isRecording || isLoading) return

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.')
      }

      const mimeType = getSupportedRecordingMimeType()

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

      streamRef.current = stream
      audioChunksRef.current = []

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data)
      }

      recorder.onstop = () => {
        const actualMimeType = recorder.mimeType || 'audio/webm'
        const audioBlob = new Blob(audioChunksRef.current, { type: actualMimeType })
        const extension = getAudioExtension(actualMimeType)

        const recordedFile = new File(
          [audioBlob],
          `recording-${Date.now()}.${extension}`,
          { type: actualMimeType }
        )

        setAudioFile(recordedFile)
        setTranscript('')
        setLanguage('')

        stopMicrophoneStream(streamRef)
        mediaRecorderRef.current = null
        audioChunksRef.current = []
      }

      recorder.start()

      setRecordingTime(0)
      recordingStartTimeRef.current = Date.now()
      setIsRecording(true)

      stopTimer(timerRef)

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartTimeRef.current) / 1000)
        setRecordingTime(elapsed)
      }, 250)
    } catch (error) {
      console.error('Speech-to-text recording error:', error)
      stopMicrophoneStream(streamRef)
      setIsRecording(false)
      alert(getMicrophoneError(error))
    }
  }

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current

    if (!recorder || recorder.state !== 'recording') return

    stopTimer(timerRef)
    recorder.stop()
    setIsRecording(false)
  }

  const handleStartVoiceRecording = async () => {
    if (isVoiceRecording || isVoiceChatLoading || isChatLoading || isRecording) return

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.')
      }

      const mimeType = getSupportedRecordingMimeType()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

      voiceStreamRef.current = stream
      voiceChunksRef.current = []

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      voiceRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) voiceChunksRef.current.push(event.data)
      }

      recorder.onstop = () => {
        stopTimer(voiceTimerRef)

        const actualMimeType = recorder.mimeType || 'audio/webm'
        const audioBlob = new Blob(voiceChunksRef.current, { type: actualMimeType })
        const extension = getAudioExtension(actualMimeType)

        const recordedFile = new File(
          [audioBlob],
          `voice-message-${Date.now()}.${extension}`,
          { type: actualMimeType }
        )

        stopMicrophoneStream(voiceStreamRef)
        voiceRecorderRef.current = null
        voiceChunksRef.current = []

        if (recordedFile.size > 0) {
          handleVoiceChat(recordedFile)
        } else {
          setChatError('No audio was recorded. Please try again.')
        }
      }

      recorder.start()

      setVoiceRecordingTime(0)
      voiceRecordingStartTimeRef.current = Date.now()
      setIsVoiceRecording(true)
      setChatError('')

      stopTimer(voiceTimerRef)

      voiceTimerRef.current = setInterval(() => {
        const elapsed = Math.floor(
          (Date.now() - voiceRecordingStartTimeRef.current) / 1000
        )
        setVoiceRecordingTime(elapsed)
      }, 250)
    } catch (error) {
      console.error('Voice recording error:', error)

      stopTimer(voiceTimerRef)
      stopMicrophoneStream(voiceStreamRef)

      voiceRecorderRef.current = null
      voiceChunksRef.current = []

      setIsVoiceRecording(false)
      setChatError(getMicrophoneError(error))
    }
  }

  const handleStopVoiceRecording = () => {
    const recorder = voiceRecorderRef.current

    if (!recorder || recorder.state !== 'recording') return

    stopTimer(voiceTimerRef)
    recorder.stop()
    setIsVoiceRecording(false)
  }

  const composerDisabled = isChatLoading || isVoiceChatLoading

  return (
    <div className="app">
      <header>
        <h1>BharatVoice AI</h1>
        <p>Your multilingual Indian voice assistant</p>
        <div className="header-controls">
          <label htmlFor="language-select">Response language</label>
          <select
            id="language-select"
            value={selectedLanguage}
            onChange={(event) => setSelectedLanguage(event.target.value)}
          >
            <option value="en-IN">English</option>
            <option value="hi-IN">Hindi</option>
            <option value="bn-IN">Bengali</option>
            <option value="gu-IN">Gujarati</option>
            <option value="kn-IN">Kannada</option>
            <option value="ml-IN">Malayalam</option>
            <option value="mr-IN">Marathi</option>
            <option value="od-IN">Odia</option>
            <option value="pa-IN">Punjabi</option>
            <option value="ta-IN">Tamil</option>
            <option value="te-IN">Telugu</option>
          </select>
        </div>
      </header>

      <main>
        <section className="upload-section">
          <h2>Speech to Text</h2>
          <p>Upload an audio file to convert speech into text.</p>

          <div className="file-upload">
            <div className="recording-controls">
              <button type="button" onClick={handleStartRecording} disabled={isRecording || isLoading}>
                Start Recording
              </button>

              <button type="button" onClick={handleStopRecording} disabled={!isRecording || isLoading}>
                Stop Recording
              </button>
            </div>

            {isRecording && (
              <p className="loading-message">
                Recording in progress: {formatTime(recordingTime)}
                <br />
                Speak into your microphone...
              </p>
            )}

            <input
              type="file"
              accept=".wav,.mp3,.ogg,.flac,.webm,.m4a,.aac"
              disabled={isLoading || isRecording}
              onChange={(event) => {
                setAudioFile(event.target.files?.[0] || null)
                setTranscript('')
                setLanguage('')
              }}
            />

            {audioFile && <p>Selected file: {audioFile.name}</p>}

            <button type="button" onClick={handleTranscribe} disabled={!audioFile || isLoading || isRecording}>
              {isLoading ? 'Transcribing...' : 'Transcribe Audio'}
            </button>

            {isLoading && (
              <p className="loading-message">Processing your audio. Please wait...</p>
            )}
          </div>

          <div className="result-section">
            <h2>Transcription Result</h2>
            {transcript && <p>{transcript}</p>}
            {language && <p>Detected Language: {language}</p>}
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

          <button type="button" onClick={handleSpeak} disabled={isSpeaking || !ttsText.trim()}>
            {isSpeaking ? 'Generating Speech...' : 'Speak'}
          </button>

          {isSpeaking && (
            <p className="loading-message">Generating your audio. Please wait...</p>
          )}

          {ttsError && <p className="error-message">{ttsError}</p>}

          {audioUrl && <audio controls src={audioUrl} />}
        </section>

        <section className="chat-section">
          <div className="chat-heading">
            <div>
              <h2>Talk to BharatVoice AI</h2>
              <p>Ask anything and BharatVoice will respond with voice.</p>
            </div>
            <button type="button" className="new-chat-button" onClick={handleNewChat}>
              New chat
            </button>
          </div>

          <div className="chat-messages">
            {chatHistory.map((message, index) => (
              <div key={index} className={`chat-message ${message.role}`}>
                <strong>
                  {message.role === 'user' ? 'You' : 'BharatVoice AI'}
                </strong>
                <p>{message.content}</p>
              </div>
            ))}

            {(isChatLoading || isVoiceChatLoading) && (
              <p className="loading-message">BharatVoice is thinking...</p>
            )}
          </div>

          {/* ChatGPT-style message composer */}
          <div
            style={{
              width: '100%',
              boxSizing: 'border-box',
              border: '1px solid #cbd5e1',
              borderRadius: '22px',
              padding: '10px 12px',
              background: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
            }}
          >
            <textarea
              rows={2}
              placeholder={
                isVoiceRecording
                  ? 'Listening... speak now'
                  : 'Message BharatVoice...'
              }
              value={chatMessage}
              onChange={(event) => setChatMessage(event.target.value)}
              disabled={composerDisabled || isVoiceRecording}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  handleChat()
                }
              }}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                border: 'none',
                outline: 'none',
                boxShadow: 'none',
                resize: 'none',
                padding: '8px 4px',
                margin: 0,
                background: 'transparent',
                fontSize: '15px',
                minHeight: '48px',
              }}
            />

            {isVoiceRecording && (
              <div
                aria-live="polite"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  padding: '4px 5px',
                  color: '#dc2626',
                  fontSize: '13px',
                }}
              >
                <span
                  style={{
                    width: '9px',
                    height: '9px',
                    borderRadius: '50%',
                    background: '#dc2626',
                    display: 'inline-block',
                  }}
                />
                Recording your voice
                <strong>{formatTime(voiceRecordingTime)}</strong>
              </div>
            )}

            {isVoiceChatLoading && (
              <div
                style={{
                  padding: '4px 5px',
                  color: '#64748b',
                  fontSize: '13px',
                }}
                aria-live="polite"
              >
                BharatVoice is processing your voice...
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '9px',
              }}
            >
              {/* Microphone button */}
              <button
                type="button"
                onClick={
                  isVoiceRecording
                    ? handleStopVoiceRecording
                    : handleStartVoiceRecording
                }
                disabled={composerDisabled || isRecording}
                aria-label={
                  isVoiceRecording ? 'Stop recording' : 'Start voice recording'
                }
                title={
                  isVoiceRecording ? 'Stop recording and send' : 'Record voice message'
                }
                style={{
                  width: '42px',
                  height: '42px',
                  minWidth: '42px',
                  padding: 0,
                  border: 'none',
                  borderRadius: '50%',
                  background: isVoiceRecording ? '#dc2626' : '#f1f5f9',
                  color: isVoiceRecording ? '#ffffff' : '#334155',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: composerDisabled || isRecording ? 'not-allowed' : 'pointer',
                  opacity: composerDisabled || isRecording ? 0.55 : 1,
                  boxShadow: 'none',
                }}
              >
                {isVoiceChatLoading ? (
                  <span
                    style={{
                      width: '18px',
                      height: '18px',
                      border: '2px solid #94a3b8',
                      borderTopColor: '#334155',
                      borderRadius: '50%',
                      display: 'inline-block',
                      animation: 'bv-spin 0.8s linear infinite',
                    }}
                  />
                ) : isVoiceRecording ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                ) : (
                  <svg
                    width="21"
                    height="21"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="9" y="2" width="6" height="13" rx="3" />
                    <path d="M5 10a7 7 0 0 0 14 0" />
                    <path d="M12 17v5" />
                    <path d="M8 22h8" />
                  </svg>
                )}
              </button>

              {/* Send button */}
              <button
                type="button"
                onClick={handleChat}
                disabled={composerDisabled || isVoiceRecording || !chatMessage.trim()}
                aria-label="Send message"
                title="Send message"
                style={{
                  width: '42px',
                  height: '42px',
                  minWidth: '42px',
                  padding: 0,
                  border: 'none',
                  borderRadius: '50%',
                  background: '#173b65',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor:
                    composerDisabled || isVoiceRecording || !chatMessage.trim()
                      ? 'not-allowed'
                      : 'pointer',
                  opacity:
                    composerDisabled || isVoiceRecording || !chatMessage.trim()
                      ? 0.45
                      : 1,
                  boxShadow: 'none',
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 2 11 13" />
                  <path d="m22 2-7 20-4-9-9-4Z" />
                </svg>
              </button>
            </div>
          </div>

          {chatError && <p className="error-message">{chatError}</p>}
        </section>
      </main>

      <style>
        {`
          @keyframes bv-spin {
            to { transform: rotate(360deg); }
          }
        `}
      </style>
    </div>
  )
}

export default App


import { useEffect, useRef, useState } from 'react'
import './App.css'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

const LANGUAGES = [
  { code: 'en-IN', name: 'English' },
  { code: 'hi-IN', name: 'Hindi' },
  { code: 'bn-IN', name: 'Bengali' },
  { code: 'gu-IN', name: 'Gujarati' },
  { code: 'kn-IN', name: 'Kannada' },
  { code: 'ml-IN', name: 'Malayalam' },
  { code: 'mr-IN', name: 'Marathi' },
  { code: 'od-IN', name: 'Odia' },
  { code: 'pa-IN', name: 'Punjabi' },
  { code: 'ta-IN', name: 'Tamil' },
  { code: 'te-IN', name: 'Telugu' },
]

function getMicrophoneError(error) {
  if (
    error?.name === 'NotAllowedError' ||
    error?.name === 'PermissionDeniedError'
  ) {
    return 'Microphone permission was denied. Allow microphone access in your browser settings and try again.'
  }

  if (
    error?.name === 'NotFoundError' ||
    error?.name === 'DevicesNotFoundError'
  ) {
    return 'No microphone was found. Connect a microphone and try again.'
  }

  if (
    error?.name === 'NotReadableError' ||
    error?.name === 'TrackStartError'
  ) {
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

  return candidates.find((type) =>
    MediaRecorder.isTypeSupported(type)
  ) || ''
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

function formatConversationDate(dateString) {
  if (!dateString) return ''

  const date = new Date(dateString)

  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

function App() {
  // =========================================
  // Navigation
  // =========================================

  const [activeView, setActiveView] = useState('chat')
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  // =========================================
  // Speech-to-Text State
  // =========================================

  const [audioFile, setAudioFile] = useState(null)
  const [transcript, setTranscript] = useState('')
  const [detectedLanguage, setDetectedLanguage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [sttError, setSttError] = useState('')

  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)

  // =========================================
  // Text-to-Speech State
  // =========================================

  const [ttsText, setTtsText] = useState('')
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [ttsError, setTtsError] = useState('')
  const [audioUrl, setAudioUrl] = useState('')

  // =========================================
  // Chat State
  // =========================================

  const [chatMessage, setChatMessage] = useState('')
  const [selectedLanguage, setSelectedLanguage] = useState('en-IN')

  const [conversationId, setConversationId] = useState(
    () => window.localStorage.getItem('bharatvoice.conversationId') || ''
  )

  const [chatHistory, setChatHistory] = useState([])
  const [savedConversations, setSavedConversations] = useState([])

  const [isChatLoading, setIsChatLoading] = useState(false)
  const [chatError, setChatError] = useState('')
  const [isHistoryLoading, setIsHistoryLoading] = useState(true)

  // =========================================
  // Voice Chat State
  // =========================================

  const [isVoiceChatLoading, setIsVoiceChatLoading] = useState(false)
  const [isVoiceRecording, setIsVoiceRecording] = useState(false)
  const [voiceRecordingTime, setVoiceRecordingTime] = useState(0)

  // =========================================
  // Refs
  // =========================================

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

  // =========================================
  // Shared Utilities
  // =========================================

  const stopTimer = (timerRefToStop) => {
    if (timerRefToStop.current) {
      clearInterval(timerRefToStop.current)
      timerRefToStop.current = null
    }
  }

  const stopMicrophoneStream = (streamRefToStop) => {
    streamRefToStop.current?.getTracks().forEach((track) => {
      track.stop()
    })

    streamRefToStop.current = null
  }

  const refreshConversations = async () => {
    setIsHistoryLoading(true)

    try {
      const response = await fetch(`${API_BASE_URL}/conversations`)

      if (!response.ok) {
        throw new Error('Unable to load conversation history.')
      }

      const data = await response.json()

      setSavedConversations(data.conversations || [])
    } catch (error) {
      console.error('Conversation history error:', error)
    } finally {
      setIsHistoryLoading(false)
    }
  }

  // =========================================
  // Component Lifecycle
  // =========================================

  useEffect(() => {
    let cancelled = false

    const loadInitialConversations = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/conversations`)

        if (!response.ok) {
          throw new Error('Unable to load conversation history.')
        }

        const data = await response.json()

        if (!cancelled) {
          setSavedConversations(data.conversations || [])
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Conversation history error:', error)
        }
      } finally {
        if (!cancelled) {
          setIsHistoryLoading(false)
        }
      }
    }

    loadInitialConversations()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => {
      stopTimer(timerRef)
      stopTimer(voiceTimerRef)

      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        mediaRecorderRef.current.onstop = null
        mediaRecorderRef.current.stop()
      }

      if (
        voiceRecorderRef.current &&
        voiceRecorderRef.current.state !== 'inactive'
      ) {
        voiceRecorderRef.current.onstop = null
        voiceRecorderRef.current.stop()
      }

      stopMicrophoneStream(streamRef)
      stopMicrophoneStream(voiceStreamRef)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl)
      }
    }
  }, [audioUrl])

  useEffect(() => {
    if (conversationId) {
      window.localStorage.setItem(
        'bharatvoice.conversationId',
        conversationId
      )
    } else {
      window.localStorage.removeItem(
        'bharatvoice.conversationId'
      )
    }
  }, [conversationId])

  // Restore the previously active conversation on application startup.
  useEffect(() => {
    const savedConversationId = initialConversationIdRef.current

    if (!savedConversationId) return undefined

    let cancelled = false

    const restoreConversation = async () => {
      try {
        const response = await fetch(
          `${API_BASE_URL}/conversations/${savedConversationId}`
        )

        if (!response.ok) {
          throw new Error('Saved conversation could not be loaded.')
        }

        const data = await response.json()

        if (cancelled) return

        setChatHistory(data.messages || [])

        if (data.language_code) {
          setSelectedLanguage(data.language_code)
        }
      } catch (error) {
        console.error('Conversation restoration error:', error)

        if (!cancelled) {
          setConversationId('')
          setChatHistory([])
        }
      }
    }

    restoreConversation()

    return () => {
      cancelled = true
    }
  }, [])

  // =========================================
  // Navigation Handlers
  // =========================================

  const handleNewChat = () => {
    // Preserve the existing database conversation.
    // Only clear the currently active conversation.
    setConversationId('')
    setChatHistory([])
    setChatMessage('')
    setChatError('')
    setActiveView('chat')
    setIsSidebarOpen(false)
  }

  const handleOpenConversation = async (id) => {
    if (!id || isChatLoading || isVoiceChatLoading) return

    try {
      setChatError('')

      const response = await fetch(
        `${API_BASE_URL}/conversations/${id}`
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Unable to open conversation.'
        )
      }

      setConversationId(data.conversation_id)
      setChatHistory(data.messages || [])
      setChatMessage('')

      if (data.language_code) {
        setSelectedLanguage(data.language_code)
      }

      setActiveView('chat')
      setIsSidebarOpen(false)
    } catch (error) {
      console.error('Open conversation error:', error)

      setChatError(
        error.message || 'Unable to open conversation.'
      )
    }
  }

  const handleDeleteConversation = async (id) => {
    if (!id) return

    const confirmed = window.confirm(
      'Delete this conversation permanently?'
    )

    if (!confirmed) return

    try {
      const response = await fetch(
        `${API_BASE_URL}/conversations/${id}`,
        { method: 'DELETE' }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Unable to delete conversation.'
        )
      }

      if (conversationId === id) {
        setConversationId('')
        setChatHistory([])
        setChatMessage('')
      }

      await refreshConversations()
    } catch (error) {
      console.error('Delete conversation error:', error)

      setChatError(
        error.message || 'Unable to delete conversation.'
      )
    }
  }

  // =========================================
  // Speech-to-Text
  // =========================================

  const handleTranscribe = async () => {
    if (!audioFile || isLoading) return

    const formData = new FormData()
    formData.append('file', audioFile)

    setIsLoading(true)
    setTranscript('')
    setDetectedLanguage('')
    setSttError('')

    try {
      const response = await fetch(
        `${API_BASE_URL}/transcribe`,
        {
          method: 'POST',
          body: formData,
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Transcription failed.'
        )
      }

      setTranscript(data.transcript || '')
      setDetectedLanguage(data.language_code || '')
    } catch (error) {
      console.error('Transcription error:', error)

      setSttError(
        error.message || 'Unable to transcribe your audio.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  // =========================================
  // Text-to-Speech
  // =========================================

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

      if (!response.ok) {
        throw new Error(
          data.detail || 'Speech generation failed.'
        )
      }

      if (!data.audio) {
        throw new Error('The speech service returned no audio.')
      }

      const audioBlob = base64ToAudioBlob(data.audio)
      const newAudioUrl = URL.createObjectURL(audioBlob)

      setAudioUrl(newAudioUrl)

      const audio = new Audio(newAudioUrl)
      await audio.play()
    } catch (error) {
      console.error('Text-to-speech error:', error)

      setTtsError(
        error.message || 'Unable to generate speech.'
      )
    } finally {
      setIsSpeaking(false)
    }
  }

  // =========================================
  // Audio Playback
  // =========================================

  const playResponseAudio = async (base64Audio) => {
    if (!base64Audio) return

    const audioBlob = base64ToAudioBlob(base64Audio)
    const responseAudioUrl = URL.createObjectURL(audioBlob)
    const audio = new Audio(responseAudioUrl)

    audio.onended = () => {
      URL.revokeObjectURL(responseAudioUrl)
    }

    audio.onerror = () => {
      URL.revokeObjectURL(responseAudioUrl)
    }

    try {
      await audio.play()
    } catch (error) {
      URL.revokeObjectURL(responseAudioUrl)
      throw error
    }
  }

  // =========================================
  // Text Chat
  // =========================================

  const handleChat = async () => {
    const userMessage = chatMessage.trim()

    if (
      !userMessage ||
      isChatLoading ||
      isVoiceChatLoading ||
      isVoiceRecording
    ) {
      return
    }

    const previousHistory = chatHistory
      .slice(-20)
      .map(({ role, content }) => ({ role, content }))

    setChatMessage('')
    setChatError('')
    setIsChatLoading(true)

    setChatHistory((previous) => [
      ...previous,
      { role: 'user', content: userMessage },
    ])

    try {
      const response = await fetch(
        `${API_BASE_URL}/chat`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: userMessage,
            language_code: selectedLanguage,
            history: previousHistory,
            conversation_id: conversationId || null,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Chat request failed.'
        )
      }

      if (data.conversation_id) {
        setConversationId(data.conversation_id)
      }

      setChatHistory((previous) => [
        ...previous,
        {
          role: 'assistant',
          content: data.response,
        },
      ])

      await refreshConversations()

      if (data.audio) {
        try {
          await playResponseAudio(data.audio)
        } catch (audioError) {
          console.warn(
            'Automatic audio playback was unavailable:',
            audioError
          )
        }
      }
    } catch (error) {
      console.error('Chat error:', error)

      setChatError(
        error.message || 'Unable to process your message.'
      )

      // Remove the optimistic user message if the request failed.
      setChatHistory((previous) =>
        previous.filter(
          (_, index) =>
            index !== previous.length - 1 ||
            previous[previous.length - 1]?.role !== 'user'
        )
      )
    } finally {
      setIsChatLoading(false)
    }
  }

  // =========================================
  // Voice Chat
  // =========================================

  const handleVoiceChat = async (recordedFile) => {
    if (
      !recordedFile ||
      isVoiceChatLoading ||
      isChatLoading
    ) {
      return
    }

    setIsVoiceChatLoading(true)
    setChatError('')

    try {
      const formData = new FormData()

      formData.append('file', recordedFile)
      formData.append('language_code', selectedLanguage)

      if (conversationId) {
        formData.append('conversation_id', conversationId)
      }

      const response = await fetch(
        `${API_BASE_URL}/voice-chat`,
        {
          method: 'POST',
          body: formData,
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Voice chat request failed.'
        )
      }

      setTranscript(data.transcript || '')
      setDetectedLanguage(data.language_code || '')

      if (data.conversation_id) {
        setConversationId(data.conversation_id)
      }

      setChatHistory((previous) => [
        ...previous,
        {
          role: 'user',
          content: data.transcript,
        },
        {
          role: 'assistant',
          content: data.response,
        },
      ])

      await refreshConversations()

      if (data.audio) {
        try {
          await playResponseAudio(data.audio)
        } catch (audioError) {
          console.warn(
            'Automatic voice playback was unavailable:',
            audioError
          )
        }
      }
    } catch (error) {
      console.error('Voice chat error:', error)

      setChatError(
        error.message || 'Unable to process your voice message.'
      )
    } finally {
      setIsVoiceChatLoading(false)
    }
  }

  // =========================================
  // Speech-to-Text Recording
  // =========================================

  const handleStartRecording = async () => {
    if (isRecording || isLoading) return

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          'Microphone access is not supported in this browser.'
        )
      }

      const mimeType = getSupportedRecordingMimeType()

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })

      streamRef.current = stream
      audioChunksRef.current = []

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      )

      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = () => {
        const actualMimeType =
          recorder.mimeType || 'audio/webm'

        const audioBlob = new Blob(
          audioChunksRef.current,
          { type: actualMimeType }
        )

        const extension = getAudioExtension(actualMimeType)

        const recordedFile = new File(
          [audioBlob],
          `recording-${Date.now()}.${extension}`,
          { type: actualMimeType }
        )

        setAudioFile(recordedFile)
        setTranscript('')
        setDetectedLanguage('')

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
        const elapsed = Math.floor(
          (Date.now() - recordingStartTimeRef.current) / 1000
        )

        setRecordingTime(elapsed)
      }, 250)
    } catch (error) {
      console.error(
        'Speech-to-text recording error:',
        error
      )

      stopMicrophoneStream(streamRef)
      setIsRecording(false)

      setSttError(getMicrophoneError(error))
    }
  }

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current

    if (!recorder || recorder.state !== 'recording') return

    stopTimer(timerRef)
    recorder.stop()
    setIsRecording(false)
  }

  // =========================================
  // Voice Chat Recording
  // =========================================

  const handleStartVoiceRecording = async () => {
    if (
      isVoiceRecording ||
      isVoiceChatLoading ||
      isChatLoading ||
      isRecording
    ) {
      return
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          'Microphone access is not supported in this browser.'
        )
      }

      const mimeType = getSupportedRecordingMimeType()

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })

      voiceStreamRef.current = stream
      voiceChunksRef.current = []

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      )

      voiceRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          voiceChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = () => {
        stopTimer(voiceTimerRef)

        const actualMimeType =
          recorder.mimeType || 'audio/webm'

        const audioBlob = new Blob(
          voiceChunksRef.current,
          { type: actualMimeType }
        )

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
          setChatError(
            'No audio was recorded. Please try again.'
          )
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

  // =========================================
  // Shared UI Values
  // =========================================

  const composerDisabled =
    isChatLoading || isVoiceChatLoading

  const activeLanguageName =
    LANGUAGES.find(
      (item) => item.code === selectedLanguage
    )?.name || 'English'

  // =========================================
  // Render
  // =========================================

  return (
    <div className="app-shell">

      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* =====================================
          Sidebar
      ===================================== */}

      <aside
        className={`app-sidebar ${
          isSidebarOpen ? 'sidebar-open' : ''
        }`}
      >
        <div className="sidebar-brand">
          <div className="brand-mark">
            <span>B</span>
          </div>

          <div className="brand-copy">
            <h1>BharatVoice</h1>
            <span>Multilingual AI</span>
          </div>

          <button
            type="button"
            className="sidebar-close-button"
            onClick={() => setIsSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            ×
          </button>
        </div>

        <button
          type="button"
          className="new-chat-sidebar-button"
          onClick={handleNewChat}
        >
          <span className="new-chat-plus">+</span>
          <span>New conversation</span>
        </button>

        <div className="sidebar-section">
          <span className="sidebar-section-label">
            WORKSPACE
          </span>

          <button
            type="button"
            className={`nav-item ${
              activeView === 'chat' ? 'nav-item-active' : ''
            }`}
            onClick={() => {
              setActiveView('chat')
              setIsSidebarOpen(false)
            }}
          >
            <span className="nav-icon">◫</span>
            <span>AI Assistant</span>
          </button>

          <button
            type="button"
            className={`nav-item ${
              activeView === 'stt' ? 'nav-item-active' : ''
            }`}
            onClick={() => {
              setActiveView('stt')
              setIsSidebarOpen(false)
            }}
          >
            <span className="nav-icon">≋</span>
            <span>Speech to Text</span>
          </button>

          <button
            type="button"
            className={`nav-item ${
              activeView === 'tts' ? 'nav-item-active' : ''
            }`}
            onClick={() => {
              setActiveView('tts')
              setIsSidebarOpen(false)
            }}
          >
            <span className="nav-icon">◖</span>
            <span>Text to Speech</span>
          </button>
        </div>

        <div className="sidebar-section history-section">
          <div className="history-heading">
            <span className="sidebar-section-label">
              RECENT CONVERSATIONS
            </span>

            <button
              type="button"
              className="history-refresh-button"
              onClick={refreshConversations}
              disabled={isHistoryLoading}
              title="Refresh history"
            >
              ↻
            </button>
          </div>

          <div className="conversation-history-list">
            {isHistoryLoading && (
              <p className="history-empty">
                Loading conversations...
              </p>
            )}

            {!isHistoryLoading &&
              savedConversations.length === 0 && (
                <p className="history-empty">
                  Your conversations will appear here.
                </p>
              )}

            {savedConversations.map((conversation) => (
              <div
                key={conversation.conversation_id}
                className={`history-item ${
                  conversationId === conversation.conversation_id
                    ? 'history-item-active'
                    : ''
                }`}
              >
                <button
                  type="button"
                  className="history-open-button"
                  onClick={() =>
                    handleOpenConversation(
                      conversation.conversation_id
                    )
                  }
                  title={conversation.title}
                >
                  <span className="history-item-title">
                    {conversation.title || 'New conversation'}
                  </span>

                  <span className="history-item-date">
                    {formatConversationDate(
                      conversation.updated_at
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  className="history-delete-button"
                  onClick={() =>
                    handleDeleteConversation(
                      conversation.conversation_id
                    )
                  }
                  aria-label="Delete conversation"
                  title="Delete conversation"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-status-dot" />

          <div>
            <strong>BharatVoice Engine</strong>
            <span>Multilingual AI workspace</span>
          </div>
        </div>
      </aside>

      {/* =====================================
          Main Application
      ===================================== */}

      <div className="app-main">

        {/* Top Navigation */}

        <div className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-button"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open navigation"
            >
              ☰
            </button>

            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>
                {activeView === 'chat' && 'AI Assistant'}
                {activeView === 'stt' && 'Speech to Text'}
                {activeView === 'tts' && 'Text to Speech'}
              </strong>
            </div>
          </div>

          <div className="topbar-right">
            <div className="language-control">
              <label htmlFor="language-select">
                Language
              </label>

              <select
                id="language-select"
                value={selectedLanguage}
                onChange={(event) =>
                  setSelectedLanguage(event.target.value)
                }
              >
                {LANGUAGES.map((item) => (
                  <option
                    key={item.code}
                    value={item.code}
                  >
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="profile-avatar" title="BharatVoice">
              B
            </div>
          </div>
        </div>

        {/* Main Content */}

        <main className="workspace-content">

          {/* =================================
              CHAT VIEW
          ================================= */}

          {activeView === 'chat' && (
            <section className="chat-workspace">

              <div className="workspace-heading">
                <div>
                  <div className="eyebrow">
                    BHARATVOICE AI WORKSPACE
                  </div>

                  <h2>
                    Your voice.
                    <span> Your language.</span>
                  </h2>

                  <p>
                    Communicate naturally with an AI assistant
                    built for India's diverse languages.
                  </p>
                </div>

                <div className="engine-status">
                  <span className="status-dot" />
                  AI Engine Ready
                </div>
              </div>

              {/* Chat Welcome */}

              {chatHistory.length === 0 && (
                <div className="welcome-section">
                  <div className="welcome-symbol">
                    <span>नमस्ते</span>
                  </div>

                  <h3>Namaste! How can I help you?</h3>

                  <p>
                    Start a conversation in {activeLanguageName},
                    or use your microphone to speak naturally.
                  </p>

                  <div className="suggestion-grid">
                    <button
                      type="button"
                      className="suggestion-card"
                      onClick={() =>
                        setChatMessage(
                          'Tell me about the latest developments in Indian technology.'
                        )
                      }
                    >
                      <span className="suggestion-icon">✦</span>
                      <strong>Explore technology</strong>
                      <span>
                        Discover technology and innovation in India
                      </span>
                    </button>

                    <button
                      type="button"
                      className="suggestion-card"
                      onClick={() =>
                        setChatMessage(
                          'Help me learn something new today.'
                        )
                      }
                    >
                      <span className="suggestion-icon">◇</span>
                      <strong>Learn something</strong>
                      <span>
                        Explore a topic and expand your knowledge
                      </span>
                    </button>

                    <button
                      type="button"
                      className="suggestion-card"
                      onClick={() =>
                        setChatMessage(
                          'Explain artificial intelligence in simple terms.'
                        )
                      }
                    >
                      <span className="suggestion-icon">◎</span>
                      <strong>Understand AI</strong>
                      <span>
                        Learn about artificial intelligence
                      </span>
                    </button>

                    <button
                      type="button"
                      className="suggestion-card"
                      onClick={() =>
                        setChatMessage(
                          'Help me practice conversational Hindi.'
                        )
                      }
                    >
                      <span className="suggestion-icon">文</span>
                      <strong>Practice languages</strong>
                      <span>
                        Improve your multilingual communication
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Conversation Messages */}

              {chatHistory.length > 0 && (
                <div className="chat-messages">
                  {chatHistory.map((message, index) => (
                    <div
                      key={`${index}-${message.role}`}
                      className={`chat-message ${
                        message.role === 'user'
                          ? 'user-message'
                          : 'assistant-message'
                      }`}
                    >
                      <div className="message-avatar">
                        {message.role === 'user' ? 'Y' : 'B'}
                      </div>

                      <div className="message-content">
                        <div className="message-author">
                          {message.role === 'user'
                            ? 'You'
                            : 'BharatVoice'}
                        </div>

                        <p>{message.content}</p>
                      </div>
                    </div>
                  ))}

                  {(isChatLoading || isVoiceChatLoading) && (
                    <div className="assistant-thinking">
                      <div className="message-avatar">
                        B
                      </div>

                      <div>
                        <strong>BharatVoice is thinking</strong>

                        <div className="thinking-dots">
                          <span />
                          <span />
                          <span />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Chat Error */}

              {chatError && (
                <div className="error-message chat-error">
                  <span>!</span>
                  {chatError}
                </div>
              )}

              {/* Chat Composer */}

              <div className="composer-area">
                {isVoiceRecording && (
                  <div
                    className="recording-indicator"
                    aria-live="polite"
                  >
                    <span className="recording-dot" />
                    <span>Listening to your voice</span>
                    <strong>
                      {formatTime(voiceRecordingTime)}
                    </strong>
                  </div>
                )}

                {isVoiceChatLoading && (
                  <div
                    className="voice-processing-indicator"
                    aria-live="polite"
                  >
                    Processing your voice message...
                  </div>
                )}

                <div className="chat-composer">
                  <textarea
                    rows={2}
                    placeholder={
                      isVoiceRecording
                        ? 'Listening... speak now'
                        : 'Message BharatVoice...'
                    }
                    value={chatMessage}
                    onChange={(event) =>
                      setChatMessage(event.target.value)
                    }
                    disabled={
                      composerDisabled || isVoiceRecording
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey
                      ) {
                        event.preventDefault()
                        handleChat()
                      }
                    }}
                  />

                  <div className="composer-bottom">
                    <span className="composer-language">
                      Responses in {activeLanguageName}
                    </span>

                    <div className="composer-actions">

                      {/* Microphone */}

                      <button
                        type="button"
                        className={`microphone-button ${
                          isVoiceRecording
                            ? 'microphone-recording'
                            : ''
                        }`}
                        onClick={
                          isVoiceRecording
                            ? handleStopVoiceRecording
                            : handleStartVoiceRecording
                        }
                        disabled={
                          composerDisabled || isRecording
                        }
                        aria-label={
                          isVoiceRecording
                            ? 'Stop recording and send'
                            : 'Start voice recording'
                        }
                        title={
                          isVoiceRecording
                            ? 'Stop recording and send'
                            : 'Record voice message'
                        }
                      >
                        {isVoiceChatLoading ? (
                          <span className="button-spinner" />
                        ) : isVoiceRecording ? (
                          <svg
                            viewBox="0 0 24 24"
                            width="21"
                            height="21"
                            fill="currentColor"
                            aria-hidden="true"
                          >
                            <rect
                              x="6"
                              y="6"
                              width="12"
                              height="12"
                              rx="2"
                            />
                          </svg>
                        ) : (
                          <svg
                            viewBox="0 0 24 24"
                            width="21"
                            height="21"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect
                              x="9"
                              y="2"
                              width="6"
                              height="13"
                              rx="3"
                            />
                            <path d="M5 10a7 7 0 0 0 14 0" />
                            <path d="M12 17v5" />
                            <path d="M8 22h8" />
                          </svg>
                        )}
                      </button>

                      {/* Send */}

                      <button
                        type="button"
                        className="send-button"
                        onClick={handleChat}
                        disabled={
                          composerDisabled ||
                          isVoiceRecording ||
                          !chatMessage.trim()
                        }
                        aria-label="Send message"
                        title="Send message"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          width="20"
                          height="20"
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
                </div>

                <p className="composer-disclaimer">
                  BharatVoice can make mistakes. Verify important information.
                </p>
              </div>
            </section>
          )}

          {/* =================================
              SPEECH TO TEXT VIEW
          ================================= */}

          {activeView === 'stt' && (
            <section className="utility-workspace">

              <div className="utility-heading">
                <div className="eyebrow">
                  AUDIO INTELLIGENCE
                </div>

                <h2>Speech to Text</h2>

                <p>
                  Convert spoken language into accurate text
                  using Sarvam speech recognition.
                </p>
              </div>

              <div className="utility-card">
                <div className="utility-card-heading">
                  <div className="utility-icon stt-icon">
                    ≋
                  </div>

                  <div>
                    <h3>Audio transcription</h3>
                    <p>
                      Upload an audio recording or record directly
                      from your microphone.
                    </p>
                  </div>
                </div>

                <div className="stt-recording-panel">
                  <div className="recording-microphone-icon">
                    <svg
                      viewBox="0 0 24 24"
                      width="28"
                      height="28"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect
                        x="9"
                        y="2"
                        width="6"
                        height="13"
                        rx="3"
                      />
                      <path d="M5 10a7 7 0 0 0 14 0" />
                      <path d="M12 17v5" />
                      <path d="M8 22h8" />
                    </svg>
                  </div>

                  <h3>
                    {isRecording
                      ? 'Recording in progress'
                      : 'Record your audio'}
                  </h3>

                  <p>
                    {isRecording
                      ? 'Speak clearly into your microphone.'
                      : 'Start recording and speak in your preferred language.'}
                  </p>

                  {isRecording && (
                    <div className="recording-timer">
                      <span className="recording-dot" />
                      {formatTime(recordingTime)}
                    </div>
                  )}

                  <div className="recording-controls">
                    {!isRecording ? (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={handleStartRecording}
                        disabled={isLoading}
                      >
                        Start recording
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="danger-button"
                        onClick={handleStopRecording}
                        disabled={isLoading}
                      >
                        Stop recording
                      </button>
                    )}
                  </div>
                </div>

                <div className="upload-divider">
                  <span />
                  <p>OR UPLOAD AN AUDIO FILE</p>
                  <span />
                </div>

                <label
                  className="audio-upload-zone"
                  htmlFor="audio-file-input"
                >
                  <span className="upload-icon">↑</span>

                  <strong>
                    {audioFile
                      ? audioFile.name
                      : 'Choose an audio file'}
                  </strong>

                  <span>
                    WAV, MP3, OGG, FLAC, WEBM, M4A or AAC
                  </span>

                  <input
                    id="audio-file-input"
                    type="file"
                    accept=".wav,.mp3,.ogg,.flac,.webm,.m4a,.aac"
                    disabled={isLoading || isRecording}
                    onChange={(event) => {
                      setAudioFile(
                        event.target.files?.[0] || null
                      )

                      setTranscript('')
                      setDetectedLanguage('')
                      setSttError('')
                    }}
                  />
                </label>

                {audioFile && (
                  <div className="selected-audio">
                    <span>Selected audio</span>
                    <strong>{audioFile.name}</strong>
                  </div>
                )}

                <button
                  type="button"
                  className="primary-button full-width-button"
                  onClick={handleTranscribe}
                  disabled={
                    !audioFile || isLoading || isRecording
                  }
                >
                  {isLoading
                    ? 'Transcribing audio...'
                    : 'Transcribe audio'}
                </button>

                {isLoading && (
                  <p className="utility-loading">
                    Processing your audio. Please wait...
                  </p>
                )}

                {sttError && (
                  <p className="error-message">
                    {sttError}
                  </p>
                )}
              </div>

              {(transcript || detectedLanguage) && (
                <div className="result-card">
                  <div className="result-card-heading">
                    <div>
                      <span className="result-label">
                        TRANSCRIPTION OUTPUT
                      </span>
                      <h3>Recognized text</h3>
                    </div>

                    {detectedLanguage && (
                      <span className="language-badge">
                        {detectedLanguage}
                      </span>
                    )}
                  </div>

                  <p className="transcript-text">
                    {transcript}
                  </p>

                  {transcript && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() =>
                        navigator.clipboard.writeText(transcript)
                      }
                    >
                      Copy transcription
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* =================================
              TEXT TO SPEECH VIEW
          ================================= */}

          {activeView === 'tts' && (
            <section className="utility-workspace">

              <div className="utility-heading">
                <div className="eyebrow">
                  AUDIO INTELLIGENCE
                </div>

                <h2>Text to Speech</h2>

                <p>
                  Transform written text into natural-sounding
                  speech in supported Indian languages.
                </p>
              </div>

              <div className="utility-card">
                <div className="utility-card-heading">
                  <div className="utility-icon tts-icon">
                    ◖
                  </div>

                  <div>
                    <h3>Speech generation</h3>
                    <p>
                      Enter your text and choose your response
                      language from the top navigation.
                    </p>
                  </div>
                </div>

                <div className="tts-language-info">
                  <span>Selected language</span>
                  <strong>
                    {activeLanguageName} ({selectedLanguage})
                  </strong>
                </div>

                <label
                  htmlFor="tts-text"
                  className="field-label"
                >
                  Text to convert
                </label>

                <textarea
                  id="tts-text"
                  className="tts-textarea"
                  placeholder="Type something you want BharatVoice to say..."
                  value={ttsText}
                  onChange={(event) =>
                    setTtsText(event.target.value)
                  }
                  disabled={isSpeaking}
                  rows={8}
                />

                <div className="tts-character-count">
                  {ttsText.length} characters
                </div>

                <button
                  type="button"
                  className="primary-button full-width-button"
                  onClick={handleSpeak}
                  disabled={
                    isSpeaking || !ttsText.trim()
                  }
                >
                  {isSpeaking
                    ? 'Generating speech...'
                    : 'Generate and play speech'}
                </button>

                {isSpeaking && (
                  <p className="utility-loading">
                    Generating your audio. Please wait...
                  </p>
                )}

                {ttsError && (
                  <p className="error-message">
                    {ttsError}
                  </p>
                )}

                {audioUrl && (
                  <div className="audio-output">
                    <div className="audio-output-heading">
                      <span>Generated audio</span>
                      <span className="audio-ready-badge">
                        Ready
                      </span>
                    </div>

                    <audio
                      controls
                      src={audioUrl}
                      className="generated-audio-player"
                    >
                      Your browser does not support audio playback.
                    </audio>
                  </div>
                )}
              </div>
            </section>
          )}

        </main>

        {/* =====================================
            Footer
        ===================================== */}

        <footer className="app-footer">
          <span>BHARATVOICE AI</span>
          <span>
            Multilingual voice intelligence for India
          </span>
        </footer>
      </div>
    </div>
  )
}

export default App

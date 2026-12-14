'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, RotateCcw, Sparkles, MessageCircle, Plus, Clock, Radio, Zap, Terminal, Mic, Check, ClipboardList, Settings, X, Eye, EyeOff, Users, ChevronDown, ScrollText } from 'lucide-react'
import DesktopStudio from '@/components/DesktopStudio'
import AgentSidebar from '@/components/AgentSidebar'
import ChatMessage from '@/components/ChatMessage'
import TypingIndicator from '@/components/TypingIndicator'
import ModelPicker from '@/components/ModelPicker'
import SettingsModal from '@/components/SettingsModal'
import type { AgentInfo } from '@/components/SettingsModal'
import type { StageCard } from '@/components/stage/StageView'
import { useLiveMic } from '@/hooks/useLiveMic'
import { useAgentVoices } from '@/hooks/useAgentVoices'
import WorkspaceEditor, { useWorkspace } from '@/components/WorkspaceEditor'
import StageView from '@/components/stage/StageView'
import StageMedia from '@/components/stage/StageMedia'
import StageRecorder from '@/components/stage/StageRecorder'
import RoomCall from '@/components/stage/RoomCall'
import { useWebSocket } from '@/hooks/useWebSocket'
import { isCallEvent, useRoomCall } from '@/hooks/useRoomCall'
import type { CastAgent } from '@/hooks/useWebSocket'
import { useTheme } from '@/contexts/ThemeContext'
import { apiUrl } from '@/lib/api'

type ViewMode = 'stage' | 'classic'

interface Message {
  id: string
  type: 'user' | 'agent' | 'system'
  agentId?: string
  agentName?: string
  agentRole?: string
  content: string
  thinking?: string
  signal?: string
  timestamp: string
  isStreaming?: boolean
}

interface ChatSummary {
  id: string
  title: string
  created_at: string
  message_count: number
}

type ScenarioMode = 'podcast_panel' | 'blind_panel' | 'chat_1on1'

const MODE_OPTIONS: { id: ScenarioMode; label: string }[] = [
  { id: 'podcast_panel', label: 'Podcast' },
  { id: 'blind_panel', label: 'Blind Panel' },
  { id: 'chat_1on1', label: '1:1 Chat' },
]

const PHASES = ['arrival', 'exploration', 'heat', 'landing'] as const

const AGENTS = [
  { id: 'alex', name: 'Alex', role: 'Moderator', color: 'var(--agent-alex)' },
  { id: 'pat', name: 'Pat', role: 'Strategist', color: 'var(--agent-pat)' },
  { id: 'elena', name: 'Elena', role: 'Skeptic', color: 'var(--agent-elena)' },
  { id: 'rico', name: 'Rico', role: 'Creative', color: 'var(--agent-rico)' },
  { id: 'leo', name: 'Leo', role: 'Analyst', color: 'var(--agent-leo)' },
]

export default function Home() {
  return process.env.NEXT_PUBLIC_DESKTOP === '1' ? <DesktopStudio /> : <BrowserHome />
}

function BrowserHome() {
  const workspace = useWorkspace()
  const { theme, setTheme, themes } = useTheme()
  const [messages, setMessages] = useState<Message[]>([])
  const [stageCard, setStageCard] = useState<StageCard | null>(null)
  const [stageCardError, setStageCardError] = useState('')
  const voices = useAgentVoices()
  const enqueueVoice = voices.enqueue
  const interruptVoice = voices.interrupt
  const muteInterruptedReply = useRef(false)
  const [pendingVoiceTurn, setPendingVoiceTurn] = useState('')
  const [replyMode, setReplyMode] = useState<'single' | 'panel'>('panel')
  const [draftAhead, setDraftAhead] = useState(false)
  const [draftReady, setDraftReady] = useState(false)
  const requestedDraft = useRef(false)
  const [input, setInput] = useState('')
  const [activeAgent, setActiveAgent] = useState<string | null>(null)
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [updateBanner, setUpdateBanner] = useState<{ tag: string; url: string; current: string } | null>(null)
  const [scenarioMode, setScenarioMode] = useState<ScenarioMode>('podcast_panel')
  const [roomCode, setRoomCode] = useState<string | null>(null)
  const [roomReady, setRoomReady] = useState(false)
  const [showReveal, setShowReveal] = useState(false)
  /** Stays true after first reveal until mode changes (so badges stay unmasked after modal dismiss) */
  const [modelsRevealed, setModelsRevealed] = useState(false)
  /** Personas from GET /agents (availability + custom_provider flags) */
  const [agentInfos, setAgentInfos] = useState<AgentInfo[]>([])
  /**
   * User-chosen cast filter for WS ?cast=. Empty = default (all available, omit param).
   * Changing this clears messages and reconnects.
   */
  const [selectedSpeakers, setSelectedSpeakers] = useState<string[]>([])
  const [castSaving, setCastSaving] = useState(false)
  const [castError, setCastError] = useState('')
  /**
   * Speakers retired mid-session via agent_removed — unchecked in picker without
   * reconnecting the WS (show continues with remaining cast).
   */
  const [sessionDropped, setSessionDropped] = useState<Set<string>>(() => new Set())
  /** Stage is the default primary UI; Classic keeps the original chat layout */
  const [viewMode, setViewMode] = useState<ViewMode>('stage')
  /** Last content_chunk agent — drives multi-speaker caption preference */
  const [lastChunkAgentId, setLastChunkAgentId] = useState<string | null>(null)
  /** Signal-lost tile animation for mid-session removals */
  const [stageRemoved, setStageRemoved] = useState<{
    id: string
    agent: {
      id: string
      name: string
      role: string
      color: string
      provider?: string
      model?: string
      avatar_url?: string | null
    }
  } | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const callIngestRef = useRef<(data: { type?: string }) => void>(() => {})
  const isStage = viewMode === 'stage'

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl()}/agents`)
      if (!res.ok) return
      const data: AgentInfo[] = await res.json()
      setAgentInfos(data)
    } catch (error) {
      console.error('Failed to fetch agents:', error)
    }
  }, [])

  useEffect(() => {
    fetchChats()
    fetchAgents()
    fetch(`${apiUrl()}/rooms/current`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.code) setRoomCode(data.code)
        if (data?.scenario === 'podcast_panel' || data?.scenario === 'blind_panel' || data?.scenario === 'chat_1on1') {
          setScenarioMode(data.scenario)
        }
        if (Array.isArray(data?.cast) && data.cast.length > 0) setSelectedSpeakers(data.cast)
      })
      .catch(() => {})
      .finally(() => setRoomReady(true))
    fetch(`${apiUrl()}/updates/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && data.update_available && !data.dismissed) {
          setUpdateBanner({
            tag: String(data.latest_tag || ''),
            url: String(data.release_url || 'https://github.com/ndmx/orchestra/releases/latest'),
            current: String(data.current_version || ''),
          })
        }
      })
      .catch(() => {})
  }, [fetchAgents])

  const fetchChats = async () => {
    try {
      const res = await fetch(`${apiUrl()}/chats`)
      if (res.ok) setChats(await res.json())
    } catch (error) { console.error('Failed to fetch chats:', error) }
  }
  
  const loadChat = async (chatId: string) => {
    try {
      const res = await fetch(`${apiUrl()}/chats/${chatId}`)
      if (res.ok) {
        const data = await res.json()
        setMessages(data.messages.map((msg: any, i: number) => ({
          id: `${chatId}-${i}`, type: msg.type, agentId: msg.agent_id, agentName: msg.agent_name,
          agentRole: msg.agent_role || AGENTS.find(a => a.id === msg.agent_id)?.role,
          content: msg.content, thinking: msg.thinking || '', signal: msg.signal, timestamp: msg.timestamp,
        })))
        setCurrentChatId(chatId)
      }
    } catch (error) { console.error('Failed to load chat:', error) }
  }
  
  const handleWebSocketMessage = useCallback((data: any) => {
    if (isCallEvent(data)) {
      callIngestRef.current(data)
      return
    }
    if (data.type === 'agent_audio') {
      if (typeof data.url === 'string' && data.url.startsWith('/stage/audio/')) enqueueVoice('', '', data.url)
    } else if (data.type === 'stage_card') {
      setStageCard({ title: data.title, items: data.items, speaker: data.speaker, image: data.image, focus: data.focus, image_prompt: data.image_prompt })
      setStageCardError('')
    } else if (data.type === 'stage_card_cleared') {
      setStageCard(null)
    } else if (data.type === 'agent_start') {
      setActiveAgent(data.agent_id)
      setMessages(prev => [...prev, {
        id: `${Date.now()}-${data.agent_id}`, type: 'agent', agentId: data.agent_id, agentName: data.agent_name,
        agentRole: data.agent_role, content: '', thinking: data.thinking || '', signal: 'none',
        timestamp: data.timestamp || new Date().toISOString(), isStreaming: true,
      }])
    } else if (data.type === 'content_chunk') {
      if (data.agent_id) setLastChunkAgentId(data.agent_id)
      setMessages(prev => prev.map(msg => msg.agentId === data.agent_id && msg.isStreaming ? { ...msg, content: msg.content + data.chunk } : msg))
    } else if (data.type === 'agent_metadata') {
      setMessages(prev => prev.map(msg => msg.agentId === data.agent_id && msg.isStreaming ? { ...msg, signal: data.signal || 'none' } : msg))
    } else if (data.type === 'agent_done') {
      if (!muteInterruptedReply.current && typeof data.full_content === 'string') enqueueVoice(data.agent_id || '', data.full_content)
      setMessages(prev => prev.map(msg => msg.agentId === data.agent_id && msg.isStreaming ? { ...msg, isStreaming: false, content: data.full_content || msg.content } : msg))
      setTimeout(() => setActiveAgent(null), 200)
    } else if (data.type === 'agent_response') {
      if (!muteInterruptedReply.current && typeof data.content === 'string') enqueueVoice(data.agent_id || '', data.content)
      setActiveAgent(data.agent_id)
      setMessages(prev => [...prev, {
        id: `${Date.now()}-${data.agent_id}`, type: 'agent', agentId: data.agent_id, agentName: data.agent_name,
        agentRole: data.agent_role, content: data.content, thinking: data.thinking || '', signal: data.signal,
        timestamp: data.timestamp || new Date().toISOString(),
      }])
      setTimeout(() => setActiveAgent(null), 500)
    } else if (data.type === 'agent_removed') {
      const name = data.agent_name || data.agent_id || 'A speaker'
      const reason = (data.reason as string | undefined) || ''
      const reasonHint =
        !reason || /connection|provider|key|lost|unreachable/i.test(reason)
          ? 'connection lost'
          : reason
      if (data.agent_id) {
        const fallback = AGENTS.find((a) => a.id === data.agent_id)
        setStageRemoved({
          id: data.agent_id,
          agent: {
            id: data.agent_id,
            name: data.agent_name || fallback?.name || data.agent_id,
            role: data.agent_role || fallback?.role || '',
            color: data.color || fallback?.color || 'var(--theme-accent)',
            provider: data.provider,
            model: data.model,
            avatar_url: data.avatar_url ?? null,
          },
        })
      }
      setSessionDropped((prev) => {
        const next = new Set(prev)
        if (data.agent_id) next.add(data.agent_id)
        return next
      })
      setActiveAgent((prev) => (prev === data.agent_id ? null : prev))
      setMessages((prev) => [
        ...prev,
        {
          id: `system-removed-${data.agent_id}-${Date.now()}`,
          type: 'system',
          content: `${name} left the panel — ${reasonHint}`,
          timestamp: new Date().toISOString(),
        },
      ])
    } else if (data.type === 'reveal') {
      setModelsRevealed(true)
      // Classic view shows the reveal modal; stage uses staggered tile flips
      setShowReveal(true)
    } else if (data.type === 'turn_interrupted') {
      interruptVoice()
      setActiveAgent(null)
      setLastChunkAgentId(null)
      setMessages(previous => previous.filter(message => !message.isStreaming || message.content)
        .map(message => message.isStreaming ? { ...message, isStreaming: false } : message))
    } else if (data.type === 'done') {
      setActiveAgent(null)
      setLastChunkAgentId(null)
      fetchChats()
    } else if (data.type === 'error') {
      console.error('Server error:', data.message); setActiveAgent(null)
    } else if (data.type === 'guest_message') {
      setMessages(prev => [...prev, {
        id: `guest-${Date.now()}`, type: 'user', content: `${data.speaker}: ${data.content}`,
        timestamp: new Date().toISOString(),
      }])
    } else if (data.type === 'seat_turn') {
      setMessages(prev => [...prev, {
        id: `seat-${data.seat_id}-${Date.now()}`, type: 'agent', agentId: data.seat_id, agentName: data.name,
        agentRole: data.kind || 'guest', content: data.content, timestamp: new Date().toISOString(),
      }])
    } else if (data.type === 'floor_offered' || data.type === 'room_joined' || data.type === 'seat_added') {
      const content = data.type === 'floor_offered'
        ? `${data.name} has the floor`
        : data.type === 'room_joined'
          ? `${data.name} joined`
          : `${data.name} sat down`
      setMessages(prev => [...prev, {
        id: `system-${data.type}-${Date.now()}`, type: 'system', content, timestamp: new Date().toISOString(),
      }])
    }
  }, [enqueueVoice, interruptVoice])

  const clearStageCard = async () => {
    try {
      const response = await fetch(`${apiUrl()}/stage/card`, { method: 'DELETE' })
      if (!response.ok) throw new Error()
      setStageCard(null)
      setStageCardError('')
    } catch {
      setStageCardError('Could not clear the shared stage card from this browser.')
    }
  }

  // WS cast filter: only when user has customized selection (omit = full available cast)
  const wsCast = selectedSpeakers.length > 0 ? selectedSpeakers : undefined

  const {
    sendMessage,
    sendRaw,
    isConnected,
    isProcessing,
    agentActivity,
    cast,
    reveal,
    clearReveal,
    currentPhase,
    sessionId,
  } = useWebSocket({
    onMessage: handleWebSocketMessage,
    scenario: scenarioMode,
    cast: wsCast,
    room: roomCode,
    roomReady,
  })
  const call = useRoomCall(sendRaw)
  callIngestRef.current = call.ingest

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const availableSpeakerIds = useMemo(
    () => agentInfos.filter((a) => a.available).map((a) => a.id),
    [agentInfos]
  )

  /** Current picker selection (default: all available), minus mid-session drops */
  const effectiveSelection = useMemo(() => {
    const base = selectedSpeakers.length > 0 ? selectedSpeakers : availableSpeakerIds
    return base.filter((id) => availableSpeakerIds.includes(id) && !sessionDropped.has(id))
  }, [selectedSpeakers, availableSpeakerIds, sessionDropped])

  const saveShowPreferences = async (change: { scenario: ScenarioMode } | { cast: string[] }) => {
    setCastSaving(true)
    setCastError('')
    try {
      const response = await fetch(`${apiUrl()}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
      })
      if (!response.ok) {
        const error = await response.json().catch(() => null)
        throw new Error(typeof error?.detail === 'string' ? error.detail : 'Could not update show settings.')
      }
      if ('scenario' in change) setScenarioMode(change.scenario)
      if ('cast' in change) setSelectedSpeakers(change.cast)
      setSessionDropped(new Set())
      setMessages([])
      setCurrentChatId(null)
      setActiveAgent(null)
      setShowReveal(false)
      setModelsRevealed(false)
      setLastChunkAgentId(null)
      setStageRemoved(null)
    } catch (error) {
      setCastError(error instanceof Error ? error.message : 'Could not update show settings.')
    } finally {
      setCastSaving(false)
    }
  }

  const handleModeChange = (mode: ScenarioMode) => {
    if (mode !== scenarioMode) void saveShowPreferences({ scenario: mode })
  }

  const handleSpeakerToggle = (agentId: string) => {
    const selected = effectiveSelection.includes(agentId)
    if (selected && effectiveSelection.length <= 1) return
    void saveShowPreferences({ cast: selected ? effectiveSelection.filter(id => id !== agentId) : [...effectiveSelection, agentId] })
  }

  const handleSpeakerCount = (count: number) => {
    const ordered = Array.from(new Set([...effectiveSelection, ...availableSpeakerIds]))
    void saveShowPreferences({ cast: ordered.slice(0, count) })
  }

  const handleDismissReveal = () => {
    setShowReveal(false)
    clearReveal()
  }

  const hasReadySpeaker = scenarioMode === 'chat_1on1'
    ? availableSpeakerIds.includes('elena')
    : availableSpeakerIds.length > 0

  const submitTurn = useCallback((content: string) => {
    if (!content.trim() || isProcessing || !isConnected) return false
    if (agentInfos.length > 0 && !hasReadySpeaker) {
      setShowSettings(true)
      return false
    }
    muteInterruptedReply.current = false
    setMessages(prev => [...prev, { id: `user-${Date.now()}`, type: 'user', content, timestamp: new Date().toISOString() }])
    sendMessage(content, replyMode)
    return true
  }, [agentInfos.length, hasReadySpeaker, isConnected, isProcessing, sendMessage, replyMode])

  const liveMic = useLiveMic({
    localStream: call.localStream,
    onSpeechStart: () => {
      muteInterruptedReply.current = true
      requestedDraft.current = false
      setDraftReady(false)
      voices.interrupt()
      sendRaw({ type: 'interrupt' })
    },
    onTurn: text => setPendingVoiceTurn(previous => previous ? `${previous} ${text}` : text),
  })

  useEffect(() => {
    if (!draftAhead || replyMode !== 'single' || isProcessing || liveMic.phase !== 'speaking' ||
      requestedDraft.current || liveMic.caption.trim().length < 35) return
    const timer = window.setTimeout(() => {
      requestedDraft.current = true
      void fetch(`${apiUrl()}/voice-draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partial: liveMic.caption.trim().slice(0, 1500) }),
      }).then(response => response.ok ? response.json() : null)
        .then(result => { if (result?.prepared) setDraftReady(true) })
        .catch(() => {})
    }, 550)
    return () => window.clearTimeout(timer)
  }, [draftAhead, replyMode, isProcessing, liveMic.phase, liveMic.caption])

  useEffect(() => {
    if (!pendingVoiceTurn || isProcessing || !isConnected || liveMic.phase === 'speaking' || liveMic.phase === 'transcribing') return
    if (!submitTurn(pendingVoiceTurn)) setInput(pendingVoiceTurn)
    setPendingVoiceTurn('')
  }, [pendingVoiceTurn, isProcessing, isConnected, liveMic.phase, submitTurn])

  const handleSend = () => {
    if (submitTurn(input)) setInput('')
  }

  const handleReset = async () => {
    try {
      const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
      const response = await fetch(`${apiUrl()}/reset${query}`, { method: 'POST' })
      if (!response.ok) throw new Error('Could not start a new conversation.')
      setCastError('')
      setMessages([])
      setCurrentChatId(null)
      setShowReveal(false)
      setSessionDropped(new Set())
      setLastChunkAgentId(null)
      setStageRemoved(null)
      await fetchChats()
    } catch (error) {
      setCastError(error instanceof Error ? error.message : 'Could not start a new conversation.')
    }
  }

  const handleRemovedAnimationDone = useCallback((agentId: string) => {
    setStageRemoved((prev) => (prev?.id === agentId ? null : prev))
  }, [])

  // Stage handles reveal via tile flip — dismiss modal state so Classic isn't surprised later
  useEffect(() => {
    if (isStage && showReveal) {
      setShowReveal(false)
      clearReveal()
    }
  }, [isStage, showReveal, clearReveal])

  // Agents for chat colors/avatars — prefer GET /agents (custom names + avatar_url)
  const displayAgents = useMemo(() => {
    return AGENTS.map((a) => {
      const info = agentInfos.find((i) => i.id === a.id)
      return {
        ...a,
        name: info?.name || a.name,
        role: info?.role || a.role,
        color: info?.color || a.color,
        avatar_url: info?.avatar_url ?? null,
      }
    })
  }, [agentInfos])

  // Sidebar: prefer live WS cast membership (mid-session removals); names/avatars from GET /agents when available
  const sidebarAgents = useMemo(() => {
    if (cast.length > 0) {
      return cast.map((c) => {
        const info = agentInfos.find((i) => i.id === c.agent_id)
        const fallback = displayAgents.find((a) => a.id === c.agent_id)
        return {
          id: c.agent_id,
          // Prefer re-fetched persona customizations so Settings changes show immediately
          name: info?.name || c.name || fallback?.name || c.agent_id,
          role: info?.role || c.role || fallback?.role || '',
          color: info?.color || c.color || fallback?.color || 'var(--theme-accent)',
          provider: c.provider,
          model: c.model,
          avatar_url: info?.avatar_url ?? c.avatar_url ?? null,
        }
      })
    }
    const ids = effectiveSelection.length > 0
      ? effectiveSelection
      : AGENTS.map((a) => a.id)
    return displayAgents.filter((a) => ids.includes(a.id))
  }, [cast, effectiveSelection, agentInfos, displayAgents])

  const [copiedChat, setCopiedChat] = useState(false)
  
  const handleCopyFullChat = async () => {
    if (messages.length === 0) return
    
    const chatText = messages.map(msg => {
      if (msg.type === 'user') {
        return `[You]\n${msg.content}`
      } else if (msg.type === 'system') {
        return `[System] ${msg.content}`
      } else {
        let text = `[${msg.agentName || 'Agent'} - ${msg.agentRole || ''}]`
        if (msg.thinking) {
          text += `\n(Thinking: ${msg.thinking})`
        }
        text += `\n${msg.content}`
        return text
      }
    }).join('\n\n---\n\n')
    
    await navigator.clipboard.writeText(chatText)
    setCopiedChat(true)
    setTimeout(() => setCopiedChat(false), 2000)
  }

  // Theme-specific labels
  const headerConfig: Record<string, { title: string; subtitle: string; icon: typeof Radio }> = {
    'mission-control': { title: 'ORCHESTRA', subtitle: '// THE LIVE PANEL', icon: Radio },
    'podcast-studio': { title: 'Orchestra', subtitle: 'A room of distinct voices', icon: Mic },
    'cyberpunk': { title: 'ORCHESTRA', subtitle: '// ON THE RECORD', icon: Zap },
    'glass-morphism': { title: 'Orchestra', subtitle: 'A room of distinct voices', icon: Sparkles },
  }

  const sidebarLabels: Record<string, string> = {
    'mission-control': 'THE LOG',
    'podcast-studio': 'Episodes',
    'cyberpunk': 'THE_LOG',
    'glass-morphism': 'Conversations',
  }

  const { title, subtitle, icon: HeaderIcon } = headerConfig[theme] || headerConfig['mission-control']
  const sidebarTitle = sidebarLabels[theme] || 'Chats'
  const showPhaseIndicator = scenarioMode !== 'chat_1on1'
  // Hide provider badges + banner until reveal (stays unmasked after modal dismiss)
  const showBlindBadges = scenarioMode === 'blind_panel' && !modelsRevealed

  return (
    <div className={`flex h-screen ${isStage ? 'bg-[#050608]' : 'bg-[var(--theme-bg)]'}`}>
      {/* Classic left agent sidebar — hidden on stage (tiles replace it) */}
      {!isStage && (
        <AgentSidebar
          agents={sidebarAgents}
          activeAgent={activeAgent}
          agentActivity={agentActivity}
          blind={showBlindBadges}
          cast={cast}
        />
      )}
      
      <div className="flex-1 flex flex-col relative z-10 min-w-0">
        {/* Header */}
        <header className={`theme-panel ${isStage ? 'mx-0 mt-0 rounded-none border-x-0 border-t-0' : 'mx-4 mt-4'} ${theme === 'mission-control' && !isStage ? 'mc-panel' : ''}`}>
          {theme === 'mission-control' && !isStage && (
            <>
              <div className="hex-corner hex-corner-tl" />
              <div className="hex-corner hex-corner-tr" />
              <div className="hex-corner hex-corner-bl" />
              <div className="hex-corner hex-corner-br" />
            </>
          )}
          {theme === 'cyberpunk' && !isStage && <div className="corner-accent" />}
          
          <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <motion.div animate={isProcessing ? { rotate: 360 } : {}} transition={{ duration: 2, repeat: isProcessing ? Infinity : 0, ease: "linear" }}>
                <HeaderIcon className="w-7 h-7 text-[var(--theme-accent)]" style={{ filter: theme === 'cyberpunk' || theme === 'mission-control' ? 'drop-shadow(0 0 10px var(--theme-accent))' : undefined }} />
              </motion.div>
              <div className="min-w-0">
                <h1 
                  className={`font-display text-xl font-bold ${theme === 'cyberpunk' ? 'glitch neon-text-pink' : ''}`}
                  style={{ 
                    color: 'var(--theme-accent)',
                    textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
                    letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.15em' : '-0.02em',
                    textShadow: theme === 'mission-control' ? '0 0 20px var(--theme-accent)' : undefined
                  }}
                  data-text={title}
                >
                  {title}
                </h1>
                <p className="text-xs text-[var(--theme-text-dim)] font-mono truncate">{subtitle}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
              {workspace.layout.order.map(control => (
                <div key={control} className={
                  workspace.layout.hidden.includes(control) &&
                  !(control === 'mic' && liveMic.phase !== 'off') &&
                  !(control === 'voices' && voices.enabled) ? 'hidden' : 'contents'
                }>
                  {{
                    view: (
                      <div className="stage-view-toggle" role="group" aria-label="View mode">
                        <button
                          type="button"
                          data-active={isStage}
                          onClick={() => setViewMode('stage')}
                          title="Watch the show"
                          className="flex items-center gap-1.5"
                        >
                          <Radio className="w-3.5 h-3.5" />
                          Show
                        </button>
                        <button
                          type="button"
                          data-active={!isStage}
                          onClick={() => setViewMode('classic')}
                          title="Read the transcript"
                          className="flex items-center gap-1.5"
                        >
                          <ScrollText className="w-3.5 h-3.5" />
                          Transcript
                        </button>
                      </div>
                    ),
                    look: (
                      <div className="stage-view-toggle" role="group" aria-label="Look">
                        {themes.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            data-active={theme === t.id}
                            onClick={() => setTheme(t.id)}
                            title={t.description}
                            className="flex items-center gap-1.5"
                          >
                            <span aria-hidden>{t.icon}</span>
                            {t.name}
                          </button>
                        ))}
                      </div>
                    ),
                    scenario: (
                      <ModeSelector
                        mode={scenarioMode}
                        onChange={handleModeChange}
                        disabled={isProcessing || castSaving}
                        theme={theme}
                      />
                    ),
                    cast: (
                      <SpeakerPicker
                        agents={agentInfos}
                        selectedIds={effectiveSelection}
                        onToggle={handleSpeakerToggle}
                        onCount={handleSpeakerCount}
                        onModelsChanged={fetchAgents}
                        onOpenSettings={() => setShowSettings(true)}
                        disabled={isProcessing}
                        saving={castSaving}
                        singleSpeaker={scenarioMode === 'chat_1on1'}
                        theme={theme}
                      />
                    ),
                    replies: (
                      <>
                        <label className="flex items-center gap-1 text-xs">
                          Reply
                          <select className="theme-input px-2 py-1 text-xs" value={replyMode} onChange={event => setReplyMode(event.target.value === 'single' ? 'single' : 'panel')}>
                            <option value="panel">Full panel</option>
                            <option value="single">One agent</option>
                          </select>
                        </label>
                        {replyMode === 'single' && (
                          <label className="flex items-center gap-1 text-xs" title="Starts one extra model request on a partial voice turn">
                            <input type="checkbox" checked={draftAhead} onChange={event => setDraftAhead(event.target.checked)} />
                            Draft ahead
                          </label>
                        )}
                      </>
                    ),
                    images: <StageMedia onShow={setStageCard} suggestion={stageCard?.image_prompt} />,
                    record: <StageRecorder localStream={call.localStream} />,
                    voices: (
                      <>
                        <button
                          type="button"
                          className="btn-secondary px-3 py-1.5 text-xs"
                          aria-pressed={voices.enabled}
                          onClick={voices.toggle}
                          title="AI-generated voices. Uses your OpenAI API key."
                        >
                          Agent voices {voices.enabled ? 'on' : 'off'}
                        </button>
                        {voices.enabled && <span role="status" className="text-xs">AI voices{voices.speaking ? ' · speaking' : ''}</span>}
                      </>
                    ),
                    mic: (
                      <button
                        type="button"
                        className="btn-secondary px-3 py-1.5 text-xs"
                        aria-pressed={liveMic.phase !== 'off'}
                        onClick={() => {
                          if (liveMic.phase !== 'off') {
                            setPendingVoiceTurn('')
                          }
                          void liveMic.toggle()
                        }}
                        title="Stream your microphone to OpenAI for transcription"
                      >
                        Live Mic {liveMic.phase === 'off' ? 'off' : 'on'}
                      </button>
                    ),
                  }[control]}
                </div>
              ))}
              {isProcessing && (
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => {
                  muteInterruptedReply.current = true
                  voices.interrupt()
                  sendRaw({ type: 'interrupt' })
                }}>Interrupt</button>
              )}
              {workspace.available && <WorkspaceEditor layout={workspace.layout} onApply={workspace.setLayout} />}
              <ConnectionStatus isConnected={isConnected} theme={theme} />
              {messages.length > 0 && (
                <button
                  onClick={handleCopyFullChat}
                  className="btn-secondary p-2.5 relative"
                  title="Copy full chat"
                >
                  {copiedChat ? (
                    <Check className="w-4 h-4 text-[var(--theme-success)]" />
                  ) : (
                    <ClipboardList className="w-4 h-4 text-[var(--theme-text-dim)]" />
                  )}
                </button>
              )}
              <button
                onClick={() => setShowSettings(true)}
                className="btn-secondary p-2.5"
                title="API Settings"
              >
                <Settings className="w-4 h-4 text-[var(--theme-text-dim)]" />
              </button>
              <button onClick={handleReset} disabled={isProcessing} className="btn-secondary p-2.5" title="New conversation">
                <RotateCcw className="w-4 h-4 text-[var(--theme-text-dim)]" />
              </button>
            </div>
          </div>
          
          {updateBanner && (
            <div className="mx-4 mt-3 px-4 py-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface)] flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-[var(--theme-text)]">
                <strong>Update available</strong>
                <span className="text-[var(--theme-text-dim)]">
                  {' '}
                  v{updateBanner.current} → {updateBanner.tag}
                </span>
              </div>
              <div className="flex gap-2">
                <a
                  href={updateBanner.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary px-3 py-1.5 text-sm"
                >
                  Get update
                </a>
                <button
                  type="button"
                  className="btn-primary px-3 py-1.5 text-sm"
                  onClick={async () => {
                    try {
                      await fetch(`${apiUrl()}/updates/quit`, { method: 'POST' })
                    } catch {
                      /* connection drops when the process exits */
                    }
                    try {
                      window.close()
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  Quit app to reopen
                </button>
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5 text-sm"
                  onClick={() => {
                    void fetch(`${apiUrl()}/updates/check`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ dismiss: true }),
                    })
                    setUpdateBanner(null)
                  }}
                >
                  Later
                </button>
              </div>
            </div>
          )}

          {/* Phase indicator — classic only (stage has RundownBar) */}
          {showPhaseIndicator && !isStage && (
            <PhaseIndicator currentPhase={currentPhase} theme={theme} />
          )}

          {/* Status bar — classic themed chrome */}
          {!isStage && (theme === 'mission-control' || theme === 'cyberpunk') && (
            <div className="px-5 py-2 border-t border-[var(--theme-border)] flex items-center gap-6 text-[10px] font-mono">
              <span className="text-[var(--theme-text-dim)]">
                {theme === 'mission-control' ? 'MESSAGES:' : 'PACKETS:'} <span className="text-[var(--theme-accent)]">{messages.length}</span>
              </span>
              <span className="text-[var(--theme-text-dim)]">
                {theme === 'mission-control' ? 'AGENTS:' : 'NODES:'} <span className="text-[var(--theme-accent)]">{sidebarAgents.length}</span>
              </span>
              {isProcessing && (
                <motion.span className="text-[var(--theme-accent)] flex items-center gap-2" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 0.5, repeat: Infinity }}>
                  {theme === 'mission-control' ? <Radio className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
                  {theme === 'mission-control' ? 'TRANSMITTING' : 'PROCESSING'}
                </motion.span>
              )}
            </div>
          )}
        </header>

        {/* Blind mode banner */}
        {showBlindBadges && (
          <div className={isStage ? 'px-3 sm:px-4 mt-2' : 'mx-4 mt-2'}>
            <div
              className="flex items-center gap-2 px-3 py-1.5 text-[11px] font-mono rounded-sm"
              style={{
                background: isStage
                  ? 'rgba(245, 158, 11, 0.12)'
                  : 'color-mix(in srgb, var(--theme-warning) 12%, var(--theme-panel))',
                border: isStage
                  ? '1px solid rgba(245, 158, 11, 0.35)'
                  : '1px solid color-mix(in srgb, var(--theme-warning) 35%, var(--theme-border))',
                color: isStage ? '#fbbf24' : 'var(--theme-warning)',
              }}
            >
              <EyeOff className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Blind Panel — everyone&apos;s off the record until the reveal</span>
            </div>
          </div>
        )}

        <RoomCall roomCode={roomCode} call={call} />
        {liveMic.phase !== 'off' && (
          <div aria-label="Live microphone" className="mx-4 mt-2 rounded border border-[var(--theme-border)] p-2 text-sm">
            <p role="status" className="text-xs text-[var(--theme-text-dim)]">
              {liveMic.phase === 'connecting' ? 'Connecting microphone…' : liveMic.phase === 'speaking'
                ? 'Listening to your turn…' : liveMic.phase === 'transcribing' ? 'Finishing transcript…'
                : pendingVoiceTurn && isProcessing ? 'Your turn is queued' : 'Listening'}
            </p>
            {liveMic.caption && <p className="mt-1 break-words">{liveMic.caption}</p>}
            {draftReady && liveMic.phase === 'speaking' && <p className="text-xs">Draft prepared. Still listening.</p>}
          </div>
        )}
        {liveMic.error && <p role="alert" className="mx-4 mt-2 text-xs text-red-400">{liveMic.error}</p>}
        {voices.error && <p role="alert" className="mx-4 mt-2 text-xs text-red-400">{voices.error}</p>}
        {castError && <p role="alert" className="mx-4 mt-2 text-xs text-red-400">{castError}</p>}
        {stageCardError && <p role="alert" className="mx-4 mt-2 text-xs text-red-400">{stageCardError}</p>}

        {agentInfos.length > 0 && !hasReadySpeaker && (
          <div className="mx-4 mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--theme-text-dim)]">
            <span>Explore the stage and room controls. Connect a provider when you’re ready to start an AI conversation.</span>
            <button type="button" className="btn-secondary px-3 py-1" onClick={() => setShowSettings(true)}>
              Connect a provider
            </button>
          </div>
        )}

        {/* Connection warning when offline */}
        {!isConnected && (
          <div className={isStage ? 'px-3 sm:px-4 mt-2' : 'mx-4 mt-2'}>
            <div className="flex items-center gap-2 px-3 py-1.5 text-[11px] font-mono rounded-sm border border-red-500/40 bg-red-950/40 text-red-300">
              <Radio className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Connection lost — attempting to rejoin the broadcast…</span>
            </div>
          </div>
        )}
        
        {isStage ? (
          <StageView
            agents={sidebarAgents}
            agentActivity={agentActivity}
            messages={messages}
            displayAgents={displayAgents}
            currentPhase={currentPhase}
            isProcessing={isProcessing}
            blind={showBlindBadges}
            modelsRevealed={modelsRevealed || scenarioMode !== 'blind_panel'}
            scenarioMode={scenarioMode}
            stageCard={stageCard}
            onClearStageCard={clearStageCard}
            lastChunkAgentId={lastChunkAgentId}
            removedAgentId={stageRemoved?.id ?? null}
            removedAgentSnapshot={stageRemoved?.agent ?? null}
            onRemovedAnimationDone={handleRemovedAnimationDone}
          />
        ) : (
          <>
            {/* Messages — classic layout */}
            <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
              {messages.length === 0 && <EmptyState theme={theme} mode={scenarioMode} />}
              <AnimatePresence>
                {messages.map((message) => (
                  <ChatMessage key={message.id} message={message} agents={displayAgents} />
                ))}
              </AnimatePresence>
              {isProcessing && <TypingIndicator activeAgent={activeAgent} agents={sidebarAgents} />}
              <div ref={messagesEndRef} />
            </div>
          </>
        )}
        
        {/* Input — guest mic on stage, classic themed panel otherwise */}
        <div className={isStage ? 'px-0 pb-0 flex-shrink-0' : 'px-4 pb-4'}>
          {isStage ? (
            <div className="stage-guest-mic px-4 py-3">
              <div className="flex items-center gap-2 mb-2">
                <Mic className="w-3.5 h-3.5 text-red-400" />
                <span className="font-mono text-[10px] tracking-[0.2em] uppercase text-slate-400">
                  Your Line (Guest)
                </span>
                {isProcessing && (
                  <span className="font-mono text-[9px] tracking-widest text-red-400/80 uppercase ml-auto animate-pulse">
                    Hold for panel
                  </span>
                )}
              </div>
              <div className="flex gap-3 max-w-4xl mx-auto">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="Open your mic — ask the panel anything…"
                  className="theme-input flex-1"
                  disabled={isProcessing}
                />
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleSend}
                  disabled={isProcessing || !input.trim()}
                  className="btn-primary px-6 flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Mic className="w-4 h-4" />
                  <span>Go Live</span>
                </motion.button>
              </div>
            </div>
          ) : (
            <div className={`theme-panel p-4 ${theme === 'mission-control' ? 'mc-panel' : ''} ${theme === 'cyberpunk' ? 'corner-accent' : ''}`}>
              {theme === 'mission-control' && (
                <>
                  <div className="hex-corner hex-corner-tl" />
                  <div className="hex-corner hex-corner-br" />
                </>
              )}
              {(theme === 'mission-control' || theme === 'cyberpunk') && (
                <div className="text-[10px] font-mono text-[var(--theme-accent)] mb-3 tracking-widest">
                  {theme === 'mission-control' ? '> COMMAND INPUT' : '> COMMAND_LINE'}
                </div>
              )}
              {theme === 'podcast-studio' && (
                <div className="text-xs font-display text-[var(--theme-accent)] mb-3">📞 Caller Line Open</div>
              )}
              <div className="flex gap-3 max-w-4xl mx-auto">
                <input
                  type="text" value={input} onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder={theme === 'cyberpunk' ? 'Enter query...' : 'Ask something...'}
                  className="theme-input flex-1" disabled={isProcessing}
                />
                <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={handleSend}
                  disabled={isProcessing || !input.trim()}
                  className="btn-primary px-6 flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" />
                  <span className={theme === 'mission-control' || theme === 'cyberpunk' ? 'tracking-wider' : ''}>
                    {theme === 'cyberpunk' ? 'EXEC' : 'Send'}
                  </span>
                </motion.button>
              </div>
            </div>
          )}
        </div>
      </div>
      
      {/* Right sidebar — classic only */}
      {!isStage && (
        <div className="w-72 theme-sidebar border-l border-[var(--theme-border)] hidden lg:flex lg:flex-col relative z-10">
          <div className={`p-5 border-b border-[var(--theme-border)] flex items-center justify-between ${theme === 'mission-control' ? 'mc-panel-header' : ''}`}>
            <h3 
              className="font-display text-sm font-semibold"
              style={{ 
                color: theme === 'mission-control' || theme === 'cyberpunk' ? 'var(--theme-accent)' : 'var(--theme-text)',
                textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
                letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.15em' : 'normal'
              }}
            >
              {sidebarTitle}
            </h3>
            <button onClick={handleReset} disabled={isProcessing} className="btn-secondary p-2" title="New chat">
              <Plus className="w-4 h-4 text-[var(--theme-text-dim)]" />
            </button>
          </div>
          
          {messages.length > 0 && !currentChatId && (
            <CurrentSessionIndicator theme={theme} messageCount={messages.length} />
          )}
          
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {chats.map((chat) => (
              <ChatCard key={chat.id} chat={chat} isActive={currentChatId === chat.id} onClick={() => loadChat(chat.id)} theme={theme} />
            ))}
            {chats.length === 0 && (
              <div className="text-center py-10">
                <MessageCircle className="w-12 h-12 mx-auto text-[var(--theme-text-dim)] mb-3 opacity-30" />
                <p className="text-sm text-[var(--theme-text-dim)]">
                  {theme === 'cyberpunk' ? 'NO_DATA_FOUND' : 'No conversations yet'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        onAgentsChanged={fetchAgents}
      />

      {/* Reveal modal — classic view only (stage uses tile flip) */}
      <AnimatePresence>
        {!isStage && showReveal && reveal && reveal.length > 0 && (
          <RevealModal agents={reveal} onDismiss={handleDismissReveal} theme={theme} />
        )}
      </AnimatePresence>
    </div>
  )
}

function ModeSelector({
  mode,
  onChange,
  disabled,
  theme,
}: {
  mode: ScenarioMode
  onChange: (m: ScenarioMode) => void
  disabled?: boolean
  theme: string
}) {
  return (
    <div
      className="flex items-center p-0.5 rounded-full bg-[var(--theme-card)] border border-[var(--theme-border)]"
      role="group"
      aria-label="Discussion mode"
    >
      {MODE_OPTIONS.map((opt) => {
        const active = mode === opt.id
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.id)}
            className="px-2.5 py-1 text-[10px] font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              borderRadius: theme === 'cyberpunk' ? 0 : 9999,
              background: active ? 'var(--theme-accent)' : 'transparent',
              color: active ? 'var(--theme-bg)' : 'var(--theme-text-dim)',
              letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.06em' : 'normal',
              textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
              fontFamily: theme === 'mission-control' || theme === 'cyberpunk' ? 'var(--font-mono)' : 'inherit',
            }}
            title={opt.label}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

function SpeakerPicker({
  agents,
  selectedIds,
  onToggle,
  onCount,
  onModelsChanged,
  onOpenSettings,
  disabled,
  saving,
  singleSpeaker,
  theme,
}: {
  agents: AgentInfo[]
  selectedIds: string[]
  onToggle: (id: string) => void
  onCount: (count: number) => void
  onModelsChanged: () => void
  onOpenSettings: () => void
  disabled?: boolean
  saving: boolean
  singleSpeaker: boolean
  theme: string
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const selectedCount = selectedIds.length
  const readyCount = agents.filter(agent => agent.available).length
  const label = singleSpeaker ? 'Cast & models (1:1)' : `Cast & models (${selectedCount})`

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-medium rounded-full bg-[var(--theme-card)] border border-[var(--theme-border)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors hover:border-[var(--theme-accent)]"
        style={{
          borderRadius: theme === 'cyberpunk' ? 0 : 9999,
          letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.06em' : 'normal',
          textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
          fontFamily: theme === 'mission-control' || theme === 'cyberpunk' ? 'var(--font-mono)' : 'inherit',
          color: 'var(--theme-text-dim)',
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Choose speakers and models"
      >
        <Users className="w-3.5 h-3.5" />
        <span>{label}</span>
        <ChevronDown
          className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full mt-2 z-40 max-h-[70vh] w-72 max-w-[85vw] overflow-y-auto theme-panel border border-[var(--theme-border)] shadow-xl p-3 space-y-3"
            style={{
              borderRadius: theme === 'cyberpunk' ? 0 : 'var(--border-radius, 8px)',
            }}
            role="dialog"
            aria-label="Cast and models"
          >
            {singleSpeaker ? (
              <p className="text-xs text-[var(--theme-text-dim)]">One-on-one uses Elena.</p>
            ) : (
              <>
                <label className="block text-sm">
                  Number of agents
                  <select
                    className="theme-input mt-1 w-full"
                    value={selectedCount}
                    disabled={disabled || saving || readyCount === 0}
                    onChange={event => onCount(Number(event.target.value))}
                  >
                    {selectedCount === 0 && <option value={0}>No agents connected</option>}
                    {Array.from({ length: readyCount }, (_, index) => index + 1).map(count => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </label>
            <ul className="space-y-0.5">
              {agents.map((agent) => {
                const checked = selectedIds.includes(agent.id)
                const unavailable = !agent.available
                const onlyOne = checked && selectedIds.length <= 1
                return (
                  <li key={agent.id}>
                    <label
                      className={`flex items-center gap-2 px-2 py-1.5 rounded-sm cursor-pointer transition-colors ${
                        unavailable
                          ? 'opacity-45 cursor-not-allowed'
                          : 'hover:bg-[var(--theme-card)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="rounded border-[var(--theme-border)] accent-[var(--theme-accent)]"
                        checked={checked}
                        disabled={disabled || saving || unavailable || onlyOne}
                        onChange={() => onToggle(agent.id)}
                      />
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: agent.color || 'var(--theme-accent)' }}
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs text-[var(--theme-text)] truncate">
                          {agent.name}
                        </span>
                        {unavailable && (
                          <span className="block text-[9px] font-mono text-[var(--theme-text-dim)]">
                            no key
                          </span>
                        )}
                      </span>
                      {agent.custom_provider && !unavailable && (
                        <span className="text-[8px] font-mono text-[var(--theme-accent)] uppercase">
                          custom
                        </span>
                      )}
                    </label>
                  </li>
                )
              })}
            </ul>
              </>
            )}
            <ModelPicker onChanged={onModelsChanged} />
            <button type="button" className="btn-secondary w-full px-3 py-2 text-xs" onClick={() => {
              setOpen(false)
              onOpenSettings()
            }}>
              Provider and subscription settings
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function PhaseIndicator({ currentPhase, theme }: { currentPhase: string | null; theme: string }) {
  return (
    <div className="px-5 py-2 border-t border-[var(--theme-border)] flex items-center gap-1.5 sm:gap-2">
      <span className="text-[9px] font-mono text-[var(--theme-text-dim)] mr-1 tracking-wider uppercase hidden sm:inline">
        Phase
      </span>
      {PHASES.map((phase, i) => {
        const active = currentPhase === phase
        const past =
          currentPhase != null &&
          PHASES.indexOf(currentPhase as (typeof PHASES)[number]) > i
        return (
          <div key={phase} className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
            {i > 0 && (
              <div
                className="h-px flex-1 min-w-[6px] transition-colors duration-300"
                style={{
                  background: past || active ? 'var(--theme-accent)' : 'var(--theme-border)',
                  opacity: past || active ? 0.7 : 0.4,
                }}
              />
            )}
            <div
              className="flex items-center gap-1.5 transition-all duration-300"
              style={{ opacity: active ? 1 : past ? 0.75 : 0.4 }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full flex-shrink-0 transition-all duration-300"
                style={{
                  backgroundColor: active || past ? 'var(--theme-accent)' : 'var(--theme-border)',
                  boxShadow: active ? '0 0 8px var(--theme-accent)' : undefined,
                  transform: active ? 'scale(1.35)' : 'scale(1)',
                }}
              />
              <span
                className="text-[9px] sm:text-[10px] font-mono tracking-wide capitalize truncate"
                style={{
                  color: active ? 'var(--theme-accent)' : 'var(--theme-text-dim)',
                  fontWeight: active ? 600 : 400,
                  textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'capitalize',
                }}
              >
                {phase}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function RevealModal({
  agents,
  onDismiss,
  theme,
}: {
  agents: CastAgent[]
  onDismiss: () => void
  theme: string
}) {
  // Fallback colors by agent_id when cast color is a hex that works fine
  const colorFor = (a: CastAgent) =>
    a.color ||
    AGENTS.find((x) => x.id === a.agent_id)?.color ||
    'var(--theme-accent)'

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)' }}
      onClick={onDismiss}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className={`theme-panel max-w-md w-full p-6 shadow-2xl relative ${theme === 'mission-control' ? 'mc-panel' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {theme === 'mission-control' && (
          <>
            <div className="hex-corner hex-corner-tl" />
            <div className="hex-corner hex-corner-tr" />
            <div className="hex-corner hex-corner-bl" />
            <div className="hex-corner hex-corner-br" />
          </>
        )}
        {theme === 'cyberpunk' && <div className="corner-accent" />}

        <button
          type="button"
          onClick={onDismiss}
          className="absolute top-3 right-3 btn-secondary p-1.5"
          title="Dismiss"
        >
          <X className="w-4 h-4 text-[var(--theme-text-dim)]" />
        </button>

        <div className="flex items-center gap-2 mb-1">
          <Eye className="w-5 h-5 text-[var(--theme-accent)]" />
          <h2
            className="font-display text-lg font-bold text-[var(--theme-accent)]"
            style={{
              textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
              letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.12em' : 'normal',
            }}
          >
            The Reveal
          </h2>
        </div>
        <p className="text-xs text-[var(--theme-text-dim)] mb-5 font-mono">
          Model identities uncovered
        </p>

        <ul className="space-y-3">
          {agents.map((agent, i) => {
            const color = colorFor(agent)
            return (
              <motion.li
                key={agent.agent_id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.12 + i * 0.1 }}
                className="flex items-baseline gap-2 flex-wrap text-sm"
              >
                <span className="font-display font-semibold" style={{ color }}>
                  {agent.name}
                </span>
                <span className="text-[var(--theme-text-dim)]">was</span>
                <span className="font-medium text-[var(--theme-text)]">
                  {agent.provider || 'Unknown'}
                </span>
                {agent.model && (
                  <>
                    <span className="text-[var(--theme-text-dim)]">—</span>
                    <span className="font-mono text-xs text-[var(--theme-text-dim)]">
                      {agent.model}
                    </span>
                  </>
                )}
              </motion.li>
            )
          })}
        </ul>

        <button
          type="button"
          onClick={onDismiss}
          className="btn-primary w-full mt-6 py-2.5 text-sm"
        >
          Continue
        </button>
      </motion.div>
    </motion.div>
  )
}

function ConnectionStatus({ isConnected, theme }: { isConnected: boolean; theme: string }) {
  if (theme === 'cyberpunk') {
    return (
      <div className="flex items-center gap-2 px-4 py-2" style={{ border: `1px solid ${isConnected ? 'var(--theme-success)' : 'var(--theme-accent)'}`, boxShadow: `0 0 10px ${isConnected ? 'var(--theme-success)' : 'var(--theme-accent)'}30` }}>
        <motion.div className="w-2 h-2" style={{ backgroundColor: isConnected ? 'var(--theme-success)' : 'var(--theme-accent)', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }} animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1, repeat: Infinity }} />
        <span className="text-xs font-display tracking-wider" style={{ color: isConnected ? 'var(--theme-success)' : 'var(--theme-accent)' }}>{isConnected ? 'LINKED' : 'OFFLINE'}</span>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--theme-card)] border border-[var(--theme-border)]">
      <motion.div className={isConnected ? 'status-online' : 'status-offline'} animate={isConnected ? { scale: [1, 1.3, 1] } : {}} transition={{ duration: 2, repeat: Infinity }} />
      <span className="text-xs text-[var(--theme-text-dim)]">{isConnected ? (theme === 'mission-control' ? 'LINK ACTIVE' : 'Connected') : 'Offline'}</span>
    </div>
  )
}

function EmptyState({ theme, mode }: { theme: string; mode: ScenarioMode }) {
  const configs: Record<string, { icon: typeof Terminal; title: string; subtitle: string }> = {
    'mission-control': { icon: Radio, title: 'STANDING BY', subtitle: 'Give the room a topic and they take it from there.' },
    'podcast-studio': { icon: Mic, title: 'The floor is yours', subtitle: 'Drop in a question and the room will pick it up and run.' },
    'cyberpunk': { icon: Terminal, title: 'STANDING BY', subtitle: 'Give the room a topic and they take it from there.' },
    'glass-morphism': { icon: Sparkles, title: 'The floor is yours', subtitle: 'Drop in a question and the room will pick it up and run.' },
  }

  const modeOverrides: Partial<Record<ScenarioMode, { title: string; subtitle: string }>> = {
    blind_panel: {
      title: theme === 'mission-control' || theme === 'cyberpunk' ? 'BLIND PANEL' : 'Blind Panel',
      subtitle: 'Models are hidden. Debate the topic — identities reveal after the first round.',
    },
    chat_1on1: {
      title: theme === 'mission-control' || theme === 'cyberpunk' ? 'DIRECT LINK' : '1:1 Chat',
      subtitle: 'A focused one-on-one conversation with a single agent.',
    },
  }

  const base = configs[theme] || configs['glass-morphism']
  const override = modeOverrides[mode]
  const Icon = base.icon
  const title = override?.title || base.title
  const subtitle = override?.subtitle || base.subtitle
  
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center py-20">
      <div className={`w-20 h-20 mx-auto mb-6 theme-panel flex items-center justify-center ${theme === 'mission-control' ? 'mc-panel' : ''}`}>
        {theme === 'mission-control' && <><div className="hex-corner hex-corner-tl" /><div className="hex-corner hex-corner-br" /></>}
        <Icon className="w-10 h-10 text-[var(--theme-accent)]" style={{ filter: theme === 'mission-control' || theme === 'cyberpunk' ? 'drop-shadow(0 0 15px var(--theme-accent))' : undefined }} />
      </div>
      <h2 className={`font-display text-2xl mb-2 ${theme === 'cyberpunk' ? 'neon-text-cyan' : ''}`} style={{ color: 'var(--theme-text)', textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none', letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.1em' : '-0.02em' }}>
        {title}
      </h2>
      <p className="text-[var(--theme-text-dim)] max-w-md mx-auto">{subtitle}</p>
    </motion.div>
  )
}

function CurrentSessionIndicator({ theme, messageCount }: { theme: string; messageCount: number }) {
  return (
    <div className="mx-4 mt-4 theme-card p-3" style={{ borderLeft: '3px solid var(--theme-accent)' }}>
      <div className="flex items-center gap-2 text-xs">
        <motion.div className="w-2 h-2 rounded-full bg-[var(--theme-accent)]" animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 1.5, repeat: Infinity }} />
        <span className="font-medium text-[var(--theme-accent)]">{theme === 'cyberpunk' ? 'ACTIVE_SESSION' : theme === 'mission-control' ? 'CURRENT MISSION' : 'Current Session'}</span>
      </div>
      <p className="text-xs text-[var(--theme-text-dim)] mt-1 font-mono">{messageCount} {theme === 'cyberpunk' ? 'packets' : 'messages'}</p>
    </div>
  )
}

function ChatCard({ chat, isActive, onClick, theme }: { chat: ChatSummary; isActive: boolean; onClick: () => void; theme: string }) {
  return (
    <button onClick={onClick} className={`w-full text-left theme-card p-3 ${isActive ? 'ring-2 ring-[var(--theme-accent)]' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 flex items-center justify-center flex-shrink-0 bg-[var(--theme-bg)]" style={{ borderRadius: 'var(--border-radius)' }}>
          <MessageCircle className="w-4 h-4 text-[var(--theme-text-dim)]" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[var(--theme-text)] truncate">{chat.title || 'Untitled'}</p>
          <div className="flex items-center gap-2 mt-1">
            <Clock className="w-3 h-3 text-[var(--theme-text-dim)]" />
            <span className="text-[11px] text-[var(--theme-text-dim)]">
              {formatDate(chat.created_at)} • {chat.message_count} {theme === 'cyberpunk' ? 'PKT' : 'msgs'}
            </span>
          </div>
        </div>
      </div>
    </button>
  )
}

function formatDate(dateStr: string): string {
  try { return `${dateStr.slice(4, 6)}/${dateStr.slice(6, 8)}` } catch { return dateStr }
}

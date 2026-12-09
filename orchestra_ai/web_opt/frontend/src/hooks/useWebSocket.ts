'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { wsUrl } from '@/lib/api'

export interface AgentActivity {
  speaking: boolean
  signal: string
  urgency: number
  wantsFloor: boolean
}

export interface CastAgent {
  agent_id: string
  name: string
  role: string
  color: string
  provider?: string
  model?: string
  /** Relative URL on the API host when the user set a custom avatar */
  avatar_url?: string | null
}

const DEFAULT_ACTIVITY: AgentActivity = {
  speaking: false,
  signal: 'none',
  urgency: 0,
  wantsFloor: false,
}

interface WebSocketOptions {
  onMessage: (data: any) => void
  onError?: (error: Event) => void
  onConnect?: () => void
  onDisconnect?: () => void
  /** Scenario name: podcast_panel | blind_panel | chat_1on1 */
  scenario?: string
  /** Optional cast filter — agent ids to include. Omitted/empty = full available cast. */
  cast?: string[]
  /** Shared room code. Undefined while the page is still loading it. */
  room?: string | null
  roomReady?: boolean
}

export function useWebSocket(options: WebSocketOptions) {
  const [isConnected, setIsConnected] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [agentActivity, setAgentActivity] = useState<Record<string, AgentActivity>>({})
  const [cast, setCast] = useState<CastAgent[]>([])
  const [blind, setBlind] = useState(false)
  const [reveal, setReveal] = useState<CastAgent[] | null>(null)
  const [currentPhase, setCurrentPhase] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [scenario, setScenario] = useState<string | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const isConnectingRef = useRef(false)
  const optionsRef = useRef(options)
  const scenarioRef = useRef(options.scenario || 'podcast_panel')
  const castRef = useRef<string[]>(options.cast || [])
  const roomRef = useRef<string | null>(options.room || null)
  const sessionIdRef = useRef<string | null>(null)
  // When true, close is intentional (scenario/cast change / unmount) — skip auto-reconnect
  const intentionalCloseRef = useRef(false)

  optionsRef.current = options
  scenarioRef.current = options.scenario || 'podcast_panel'
  castRef.current = options.cast || []
  roomRef.current = options.room || null

  const resetActivity = useCallback(() => {
    setAgentActivity({})
  }, [])

  const updateAgentActivity = useCallback(
    (agentId: string, patch: Partial<AgentActivity>) => {
      setAgentActivity((prev) => ({
        ...prev,
        [agentId]: {
          ...(prev[agentId] || DEFAULT_ACTIVITY),
          ...patch,
        },
      }))
    },
    []
  )

  const connect = useCallback((opts?: { force?: boolean; clearSession?: boolean }) => {
    if (!opts?.force && (isConnectingRef.current || wsRef.current?.readyState === WebSocket.OPEN)) {
      return
    }

    // Tear down existing socket if forcing a reconnect
    if (opts?.force && wsRef.current) {
      intentionalCloseRef.current = true
      try {
        wsRef.current.close(1000, 'Reconnecting')
      } catch {
        /* ignore */
      }
      wsRef.current = null
    }

    if (opts?.clearSession) {
      sessionIdRef.current = null
      setSessionId(null)
    }

    isConnectingRef.current = true
    intentionalCloseRef.current = false

    const params = new URLSearchParams()
    params.set('scenario', scenarioRef.current)
    if (sessionIdRef.current) {
      params.set('session_id', sessionIdRef.current)
    }
    if (castRef.current.length > 0 && !roomRef.current) {
      params.set('cast', castRef.current.join(','))
    }
    if (roomRef.current) {
      params.set('room', roomRef.current)
      const name = window.localStorage.getItem('orchestra-display-name')
      if (name) params.set('name', name)
    }

    const socketUrl = `${wsUrl()}/ws/chat?${params.toString()}`

    console.log('Connecting to WebSocket:', socketUrl)

    try {
      const ws = new WebSocket(socketUrl)

      ws.onopen = () => {
        console.log('WebSocket connected')
        isConnectingRef.current = false
        setIsConnected(true)
        optionsRef.current.onConnect?.()
      }

      ws.onclose = (event) => {
        console.log('WebSocket disconnected:', event.code, event.reason)
        isConnectingRef.current = false
        // Only clear ref if this socket is still current (avoid race on force-reconnect)
        if (wsRef.current === ws) {
          wsRef.current = null
          setIsConnected(false)
          setIsProcessing(false)
          optionsRef.current.onDisconnect?.()
        }

        const wasIntentional = intentionalCloseRef.current
        intentionalCloseRef.current = false

        // Only auto-reconnect on unexpected closes
        if (!wasIntentional && event.code !== 1000) {
          if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current)
          }
          reconnectTimeoutRef.current = setTimeout(() => {
            console.log('Attempting to reconnect...')
            connect()
          }, 3000)
        }
      }

      ws.onerror = (error) => {
        console.error('WebSocket error:', error)
        isConnectingRef.current = false
        optionsRef.current.onError?.(error)
      }

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          console.log('WebSocket message:', data.type)

          if (data.type === 'session_created') {
            if (data.session_id) {
              sessionIdRef.current = data.session_id
              setSessionId(data.session_id)
            }
            if (data.scenario) {
              setScenario(data.scenario)
            }
          } else if (data.type === 'cast') {
            setBlind(!!data.blind)
            setCast(Array.isArray(data.agents) ? data.agents : [])
            // Fresh cast — clear any previous reveal
            setReveal(null)
          } else if (data.type === 'reveal') {
            setReveal(Array.isArray(data.agents) ? data.agents : [])
            setBlind(false)
            // Merge provider/model into cast for badges after reveal
            if (Array.isArray(data.agents)) {
              setCast(data.agents)
            }
          } else if (data.type === 'agent_removed') {
            // Mid-session retirement — drop from sidebar cast; show continues
            const removedId = data.agent_id as string | undefined
            if (removedId) {
              setCast((prev) => prev.filter((a) => a.agent_id !== removedId))
              setAgentActivity((prev) => {
                if (!(removedId in prev)) return prev
                const next = { ...prev }
                delete next[removedId]
                return next
              })
            }
          } else if (data.type === 'phase_changed') {
            setCurrentPhase(data.phase ?? null)
          } else if (data.type === 'ack') {
            setIsProcessing(true)
          } else if (data.type === 'agent_start') {
            if (data.agent_id) {
              updateAgentActivity(data.agent_id, {
                speaking: true,
                signal: 'none',
                urgency: 0,
                wantsFloor: false,
              })
            }
          } else if (data.type === 'agent_metadata') {
            if (data.agent_id) {
              updateAgentActivity(data.agent_id, {
                signal: data.signal ?? 'none',
                urgency: typeof data.urgency === 'number' ? data.urgency : 0,
                wantsFloor: !!data.wants_floor,
              })
            }
          } else if (data.type === 'agent_done' || data.type === 'agent_error') {
            if (data.agent_id) {
              updateAgentActivity(data.agent_id, {
                speaking: false,
                wantsFloor: false,
              })
            }
          } else if (data.type === 'done' || data.type === 'turn_interrupted') {
            setIsProcessing(false)
            resetActivity()
            setCurrentPhase(null)
          } else if (data.type === 'error') {
            setIsProcessing(false)
            console.error('Server error:', data.message)
          }

          optionsRef.current.onMessage(data)
        } catch (error) {
          console.error('Failed to parse message:', error)
        }
      }

      wsRef.current = ws
    } catch (error) {
      console.error('Failed to create WebSocket:', error)
      isConnectingRef.current = false
    }
  }, [resetActivity, updateAgentActivity])

  const disconnect = useCallback(() => {
    console.log('Disconnecting WebSocket...')
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }
    intentionalCloseRef.current = true
    if (wsRef.current) {
      wsRef.current.close(1000, 'Component unmounting')
      wsRef.current = null
    }
    isConnectingRef.current = false
  }, [])

  const sendMessage = useCallback((content: string, replyMode: "single" | "panel" = "panel") => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      console.log('Sending message:', content.substring(0, 50))
      const speaker = window.localStorage.getItem('orchestra-display-name') || undefined
      wsRef.current.send(JSON.stringify({ content, speaker, reply_mode: replyMode }))
    } else {
      console.error('WebSocket not connected, state:', wsRef.current?.readyState)
    }
  }, [])

  const sendRaw = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload))
    }
  }, [])

  // Initial connect + reconnect when scenario or cast filter changes
  const requestedScenario = options.scenario || 'podcast_panel'
  const requestedCastKey = (options.cast || []).slice().sort().join(',')
  const roomKey = options.room || ''
  useEffect(() => {
    if (!options.roomReady) return
    // Reset session-scoped state on scenario / cast switch
    setCast([])
    setBlind(false)
    setReveal(null)
    setCurrentPhase(null)
    setScenario(null)
    resetActivity()
    setIsProcessing(false)

    const timer = setTimeout(() => {
      connect({ force: true, clearSession: true })
    }, 100)

    return () => {
      clearTimeout(timer)
      disconnect()
    }
  }, [requestedScenario, requestedCastKey, roomKey, options.roomReady, connect, disconnect, resetActivity])

  const clearReveal = useCallback(() => {
    setReveal(null)
  }, [])

  return {
    isConnected,
    isProcessing,
    sendMessage,
    sendRaw,
    reconnect: () => connect({ force: true }),
    agentActivity,
    cast,
    blind,
    reveal,
    clearReveal,
    currentPhase,
    sessionId,
    scenario,
  }
}

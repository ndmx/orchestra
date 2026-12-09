'use client'

import { apiUrl } from '@/lib/api'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ChevronRight, ScrollText } from 'lucide-react'
import type { AgentActivity } from '@/hooks/useWebSocket'
import ChatMessage from '@/components/ChatMessage'
import AgentTile, { type StageAgent } from './AgentTile'
import Chyron from './Chyron'
import CaptionBand, { type CaptionSource } from './CaptionBand'
import Ticker from './Ticker'
import RundownBar from './RundownBar'
import OnAirLamp from './OnAirLamp'

export interface StageMessage {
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

interface DisplayAgent extends StageAgent {
  color: string
}

export type StageCard = {
  title: string
  items: string[]
  speaker: string
  image?: { id: string; name: string; url: string }
  focus?: string
  image_prompt?: string
}

const HIGHLIGHT_POSITION: Record<string, string> = {
  'top-left': 'left-0 top-0',
  'top-right': 'right-0 top-0',
  'bottom-left': 'bottom-0 left-0',
  'bottom-right': 'bottom-0 right-0',
  center: 'left-1/4 top-1/4',
}

interface StageViewProps {
  agents: DisplayAgent[]
  agentActivity: Record<string, AgentActivity>
  messages: StageMessage[]
  displayAgents: Array<{
    id: string
    name: string
    role: string
    color: string
    avatar_url?: string | null
  }>
  currentPhase: string | null
  isProcessing: boolean
  blind: boolean
  modelsRevealed: boolean
  scenarioMode: string
  stageCard: StageCard | null
  onClearStageCard: () => void
  /** Most recent content_chunk agent (for multi-speaker caption switch) */
  lastChunkAgentId?: string | null
  /** agent_id that just got agent_removed — triggers signal-lost then exit */
  removedAgentId?: string | null
  /** Snapshot of agent at removal time (cast already dropped them) */
  removedAgentSnapshot?: DisplayAgent | null
  onRemovedAnimationDone?: (agentId: string) => void
}

const DEFAULT_ACTIVITY: AgentActivity = {
  speaking: false,
  signal: 'none',
  urgency: 0,
  wantsFloor: false,
}

const SCENARIO_FALLBACK: Record<string, string> = {
  podcast_panel: 'ORCHESTRA — LIVE FROM THE PANEL',
  blind_panel: 'BLIND PANEL — EVERYONE OFF THE RECORD UNTIL THE REVEAL',
  chat_1on1: 'ONE ON ONE — JUST THE TWO OF YOU',
}

export default function StageView({
  agents,
  agentActivity,
  messages,
  displayAgents,
  currentPhase,
  isProcessing,
  blind,
  modelsRevealed,
  scenarioMode,
  stageCard,
  onClearStageCard,
  lastChunkAgentId = null,
  removedAgentId = null,
  removedAgentSnapshot = null,
  onRemovedAnimationDone,
}: StageViewProps) {
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const transcriptEndRef = useRef<HTMLDivElement>(null)

  // Departing agents: keep tile visible for signal-lost animation
  const [departing, setDeparting] = useState<
    Array<{ agent: DisplayAgent; until: number }>
  >([])

  useEffect(() => {
    if (!removedAgentId || !removedAgentSnapshot) return
    setDeparting((prev) => {
      if (prev.some((d) => d.agent.id === removedAgentId)) return prev
      return [
        ...prev,
        {
          agent: removedAgentSnapshot,
          until: Date.now() + 2000,
        },
      ]
    })
    const t = window.setTimeout(() => {
      setDeparting((prev) => prev.filter((d) => d.agent.id !== removedAgentId))
      onRemovedAnimationDone?.(removedAgentId)
    }, 2000)
    return () => window.clearTimeout(t)
  }, [removedAgentId, removedAgentSnapshot, onRemovedAnimationDone])

  // Session timer starts at first message
  const sessionStart = useMemo(() => {
    if (messages.length === 0) return null
    return messages[0]?.timestamp || null
  }, [messages])

  // Thinking per agent from streaming messages (pre-content)
  const thinkingByAgent = useMemo(() => {
    const map: Record<string, string> = {}
    for (const m of messages) {
      if (
        m.type === 'agent' &&
        m.agentId &&
        m.isStreaming &&
        m.thinking &&
        m.thinking.trim() &&
        !(m.content && m.content.trim())
      ) {
        map[m.agentId] = m.thinking
      }
    }
    return map
  }, [messages])

  // Caption sources: all currently streaming agents with content
  const captionSources: CaptionSource[] = useMemo(() => {
    return messages
      .filter(
        (m): m is StageMessage & { agentId: string } =>
          m.type === 'agent' &&
          !!m.agentId &&
          !!m.isStreaming &&
          !!m.content?.trim()
      )
      .map((m) => {
        const a = agents.find((x) => x.id === m.agentId) || displayAgents.find((x) => x.id === m.agentId)
        return {
          agentId: m.agentId,
          agentName: m.agentName || a?.name || 'Agent',
          content: m.content,
          color: a?.color || '#94a3b8',
        }
      })
  }, [messages, agents, displayAgents])

  // Leo research desk ticker
  const leoItems = useMemo(() => {
    return messages
      .filter(
        (m) =>
          m.type === 'agent' &&
          m.agentId === 'leo' &&
          !m.isStreaming &&
          m.content?.trim()
      )
      .map((m) => m.content)
  }, [messages])

  // Chyron: primary speaking agent
  const speakingAgent = useMemo(() => {
    // Prefer last chunk speaker if speaking, else first speaking in cast
    if (lastChunkAgentId) {
      const act = agentActivity[lastChunkAgentId]
      if (act?.speaking) {
        const a = agents.find((x) => x.id === lastChunkAgentId)
        if (a) return a
      }
    }
    for (const a of agents) {
      if (agentActivity[a.id]?.speaking) return a
    }
    // streaming message fallback
    const streaming = messages.find((m) => m.isStreaming && m.type === 'agent' && m.agentId)
    if (streaming?.agentId) {
      return agents.find((x) => x.id === streaming.agentId) || null
    }
    return null
  }, [agents, agentActivity, lastChunkAgentId, messages])

  const speakingActivity = speakingAgent
    ? agentActivity[speakingAgent.id] || DEFAULT_ACTIVITY
    : DEFAULT_ACTIVITY

  const anyoneSpeaking = agents.some((a) => agentActivity[a.id]?.speaking)

  // Merge live cast + departing for tile grid
  const wallAgents = useMemo(() => {
    const liveIds = new Set(agents.map((a) => a.id))
    const extra = departing
      .filter((d) => !liveIds.has(d.agent.id))
      .map((d) => d.agent)
    return [...agents, ...extra]
  }, [agents, departing])

  const departingIds = useMemo(
    () => new Set(departing.map((d) => d.agent.id)),
    [departing]
  )

  // Moderator = role contains moderator or id alex
  const isMod = useCallback(
    (a: DisplayAgent) =>
      a.id === 'alex' || /moderator|host/i.test(a.role || ''),
    []
  )

  // Sort: moderator first (center-ish), then rest
  const orderedAgents = useMemo(() => {
    const mods = wallAgents.filter(isMod)
    const rest = wallAgents.filter((a) => !isMod(a))
    return [...mods, ...rest]
  }, [wallAgents, isMod])

  const showRundown = scenarioMode !== 'chat_1on1'
  const isBlind = blind && !modelsRevealed
  const showRevealFlip = modelsRevealed

  useEffect(() => {
    if (transcriptOpen) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, transcriptOpen])

  const tileCount = orderedAgents.length
  const gridClass =
    tileCount <= 1
      ? 'grid-cols-1 max-w-md mx-auto'
      : tileCount === 2
        ? 'grid-cols-2 max-w-3xl mx-auto'
        : tileCount === 3
          ? 'grid-cols-3 max-w-4xl mx-auto'
          : tileCount === 4
            ? 'grid-cols-2 sm:grid-cols-4 max-w-5xl mx-auto'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 max-w-6xl mx-auto'

  const tickerFallback =
    SCENARIO_FALLBACK[scenarioMode] || 'ORCHESTRA LIVE'

  return (
    <div className="stage-view flex flex-col flex-1 min-h-0 relative overflow-hidden">
      {/* Studio backdrop */}
      <div className="stage-backdrop pointer-events-none absolute inset-0" />

      <div className="relative z-10 flex flex-col flex-1 min-h-0">
        {/* Top furniture: ON AIR + Rundown */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-3 sm:px-4 pt-3 pb-2">
          <OnAirLamp isProcessing={isProcessing} sessionStart={sessionStart} />
          <div className="flex-1 min-w-0 sm:px-4">
            <RundownBar currentPhase={currentPhase} hidden={!showRundown} />
          </div>
          <button
            type="button"
            onClick={() => setTranscriptOpen((v) => !v)}
            className="flex items-center gap-1.5 self-end sm:self-auto px-2.5 py-1.5 font-mono text-[10px] tracking-[0.12em] uppercase border border-white/15 bg-black/40 text-slate-300 hover:border-white/30 hover:text-white transition-colors"
            title={transcriptOpen ? 'Hide transcript' : 'Show transcript'}
          >
            <ScrollText className="w-3.5 h-3.5" />
            {transcriptOpen ? 'Hide' : 'Transcript'}
            {transcriptOpen ? (
              <ChevronRight className="w-3 h-3" />
            ) : (
              <ChevronLeft className="w-3 h-3" />
            )}
          </button>
        </div>

        {/* Main stage + optional transcript */}
        <div className="flex flex-1 min-h-0 relative">
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {/* Video wall */}
            <div className="flex-1 min-h-0 relative px-3 sm:px-4 pb-2">
              <div className="h-full flex items-center justify-center">
                {orderedAgents.length === 0 ? (
                  <div className="text-center py-16">
                    <p className="stage-kicker text-[10px] text-slate-500 mb-3">Empty room</p>
                    <p className="stage-display text-2xl sm:text-3xl text-slate-300 mb-2">
                      Nobody&apos;s miked up yet
                    </p>
                    <p className="text-sm text-slate-500 max-w-sm mx-auto">
                      Add a voice in Settings — a key, a subscription, or a local model — and they&apos;ll take the stage.
                    </p>
                  </div>
                ) : (
                  <div className={`grid ${gridClass} gap-2 sm:gap-3 w-full content-center`}>
                    <AnimatePresence mode="popLayout">
                      {orderedAgents.map((agent, idx) => {
                        const activity = agentActivity[agent.id] || DEFAULT_ACTIVITY
                        const mod = isMod(agent)
                        // Moderator gets more vertical presence when 3+
                        const featured = mod && tileCount >= 3
                        return (
                          <div
                            key={agent.id}
                            className={`relative w-full aspect-[3/4] sm:aspect-[4/5] ${
                              featured ? 'sm:z-10' : ''
                            }`}
                            style={
                              featured
                                ? { minHeight: tileCount <= 3 ? 180 : 150 }
                                : { minHeight: 130 }
                            }
                          >
                            <div
                              className={`absolute inset-0 ${featured ? 'sm:scale-[1.04] sm:origin-center' : ''}`}
                            >
                              <AgentTile
                                agent={agent}
                                activity={activity}
                                someoneElseSpeaking={anyoneSpeaking && !activity.speaking}
                                isModerator={mod}
                                featured={featured}
                                blind={isBlind}
                                revealed={showRevealFlip || !isBlind}
                                revealIndex={idx}
                                thinking={thinkingByAgent[agent.id] || null}
                                signalLost={departingIds.has(agent.id)}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </AnimatePresence>
                  </div>
                )}
              </div>

              {/* Lower-third chyron over stage */}
              <Chyron
                name={speakingAgent?.name || null}
                role={speakingAgent?.role || null}
                signal={speakingActivity.signal}
                color={speakingAgent?.color || '#94a3b8'}
                visible={!!speakingAgent && speakingActivity.speaking}
              />
            </div>

            {stageCard && (
              <section aria-label="Shared stage card" className="relative z-20 mx-3 mb-3 flex-shrink-0 rounded border border-white/20 bg-slate-950/95 p-3 text-slate-100 sm:mx-4" aria-live="polite">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-300">On stage · {stageCard.speaker}</p>
                    <h2 className="text-lg font-semibold">{stageCard.title}</h2>
                  </div>
                  <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClearStageCard}>Clear card</button>
                </div>
                {stageCard.image && (
                  <figure className="relative mx-auto mt-2 w-fit max-w-full">
                    {/* Stage assets are raster images served by the room's conductor. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${apiUrl()}${stageCard.image.url}`} alt={stageCard.image.name} className="max-h-[28vh] max-w-full rounded object-contain" />
                    {stageCard.focus && HIGHLIGHT_POSITION[stageCard.focus] && (
                      <span aria-label={`Highlight: ${stageCard.focus.replace('-', ' ')}`} className={`pointer-events-none absolute h-1/2 w-1/2 rounded border-4 border-yellow-300 bg-yellow-300/10 ${HIGHLIGHT_POSITION[stageCard.focus]}`} />
                    )}
                  </figure>
                )}
                {stageCard.image_prompt && <p className="mt-2 text-sm">Suggested visual: {stageCard.image_prompt}. Review it under Stage images.</p>}
                <ul className="mt-2 grid gap-2 text-sm sm:grid-flow-col sm:auto-cols-fr">
                  {stageCard.items.map((item, index) => <li key={index} className="rounded bg-white/10 p-2">{item}</li>)}
                </ul>
              </section>
            )}

            {/* Captions */}
            <div className="px-0 flex-shrink-0">
              <CaptionBand
                sources={captionSources}
                preferredAgentId={lastChunkAgentId}
              />
            </div>

            {/* Ticker */}
            <div className="flex-shrink-0">
              <Ticker leoItems={leoItems} fallback={tickerFallback} />
            </div>
          </div>

          {/* Transcript drawer */}
          <AnimatePresence>
            {transcriptOpen && (
              <motion.aside
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 340, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                className="stage-transcript flex-shrink-0 border-l border-white/10 overflow-hidden hidden sm:flex flex-col"
                style={{ background: 'rgba(5,6,10,0.95)' }}
              >
                <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between flex-shrink-0">
                  <span className="font-mono text-[10px] tracking-[0.18em] uppercase text-slate-400">
                    Full Transcript
                  </span>
                  <button
                    type="button"
                    onClick={() => setTranscriptOpen(false)}
                    className="p-1 text-slate-500 hover:text-slate-200"
                    title="Collapse"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
                  {messages.length === 0 && (
                    <p className="text-xs text-slate-600 font-mono text-center py-8">
                      No messages yet
                    </p>
                  )}
                  {messages.map((message) => (
                    <ChatMessage
                      key={message.id}
                      message={message}
                      agents={displayAgents}
                    />
                  ))}
                  <div ref={transcriptEndRef} />
                </div>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mobile transcript overlay */}
      <AnimatePresence>
        {transcriptOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="sm:hidden absolute inset-0 z-40 flex flex-col"
            style={{ background: 'rgba(5,6,10,0.97)' }}
          >
            <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.18em] uppercase text-slate-400">
                Full Transcript
              </span>
              <button
                type="button"
                onClick={() => setTranscriptOpen(false)}
                className="px-2 py-1 font-mono text-[10px] text-slate-300 border border-white/15"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
              {messages.map((message) => (
                <ChatMessage
                  key={message.id}
                  message={message}
                  agents={displayAgents}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

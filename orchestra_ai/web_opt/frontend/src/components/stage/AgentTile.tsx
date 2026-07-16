'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Hand, HelpCircle } from 'lucide-react'
import type { AgentActivity } from '@/hooks/useWebSocket'
import { resolveAgentAvatar, isRemoteAvatar } from '@/lib/agentAvatar'

export interface StageAgent {
  id: string
  name: string
  role: string
  color: string
  provider?: string
  model?: string
  avatar_url?: string | null
}

interface AgentTileProps {
  agent: StageAgent
  activity: AgentActivity
  /** Someone else on the panel is speaking */
  someoneElseSpeaking: boolean
  isModerator?: boolean
  blind?: boolean
  /** After reveal (or not blind) show provider/model under name */
  revealed?: boolean
  /** Stagger delay index for reveal flip */
  revealIndex?: number
  /** Non-empty thinking text → thought bubble */
  thinking?: string | null
  /** Signal-lost departure animation */
  signalLost?: boolean
  /** Larger tile in the video wall */
  featured?: boolean
}

const DEFAULT_ACTIVITY: AgentActivity = {
  speaking: false,
  signal: 'none',
  urgency: 0,
  wantsFloor: false,
}

function WaveformBars({ color }: { color: string }) {
  return (
    <div className="stage-waveform flex items-end gap-[2px] h-3">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="stage-waveform-bar block w-[3px] rounded-sm"
          style={{
            backgroundColor: color,
            animationDelay: `${i * 0.09}s`,
            boxShadow: `0 0 4px ${color}80`,
          }}
        />
      ))}
    </div>
  )
}

function AvatarImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  if (isRemoteAvatar(src)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} className={className} draggable={false} />
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} draggable={false} />
  )
}

export default function AgentTile({
  agent,
  activity: activityProp,
  someoneElseSpeaking,
  isModerator = false,
  blind = false,
  revealed = false,
  revealIndex = 0,
  thinking = null,
  signalLost = false,
  featured = false,
}: AgentTileProps) {
  const activity = activityProp || DEFAULT_ACTIVITY
  const speaking = activity.speaking
  const wantsFloor = activity.wantsFloor && !speaking
  const urgency = typeof activity.urgency === 'number' ? activity.urgency : 0
  const listening = someoneElseSpeaking && !speaking && !wantsFloor

  const color = agent.color || '#64748b'
  const avatarSrc = resolveAgentAvatar(agent.id, agent.avatar_url)

  // Thought bubble: show while parent still passes thinking (pre-content stream).
  // Note: agent_start sets speaking=true immediately, so we key off `thinking` only.
  const [showThought, setShowThought] = useState(false)
  const [thoughtText, setThoughtText] = useState('')

  useEffect(() => {
    if (thinking && thinking.trim()) {
      const raw = thinking.trim()
      setThoughtText(raw.length > 140 ? `${raw.slice(0, 140)}…` : raw)
      setShowThought(true)
      const t = window.setTimeout(() => setShowThought(false), 6000)
      return () => window.clearTimeout(t)
    }
    // Parent clears thinking once content chunks arrive → dismiss bubble
    setShowThought(false)
  }, [thinking])

  // Reveal flip state
  const [flipped, setFlipped] = useState(!blind || revealed)
  useEffect(() => {
    if (blind && !revealed) {
      setFlipped(false)
      return
    }
    if (revealed || !blind) {
      const delay = revealed && blind === false ? revealIndex * 180 + 120 : 0
      // When transitioning from blind→revealed, stagger
      const t = window.setTimeout(() => setFlipped(true), delay)
      return () => window.clearTimeout(t)
    }
  }, [blind, revealed, revealIndex])

  const edgeGlow = speaking
    ? `0 0 0 2px ${color}, 0 0 24px ${color}99, 0 0 48px ${color}40`
    : wantsFloor
      ? `0 0 0 1.5px ${color}cc, 0 0 16px ${color}55`
      : `0 0 0 1px ${color}55, 0 0 12px ${color}22`

  const scale = speaking ? 1.02 : wantsFloor ? 1.04 : featured || isModerator ? 1 : 1
  const brightness = speaking ? 1.12 : listening ? 0.72 : 1

  return (
    <motion.div
      layout
      className={`stage-agent-tile relative ${featured || isModerator ? 'stage-agent-tile--mod' : ''}`}
      style={{ ['--agent-color' as string]: color }}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{
        opacity: signalLost ? 0.85 : 1,
        scale: signalLost ? 0.98 : scale,
        filter: signalLost ? 'grayscale(0.7)' : `brightness(${brightness})`,
      }}
      exit={{
        opacity: 0,
        scale: 0.85,
        filter: 'grayscale(1)',
        transition: { duration: 0.45 },
      }}
      transition={{ type: 'spring', stiffness: 280, damping: 26 }}
    >
      {/* Thought bubble */}
      <AnimatePresence>
        {showThought && thoughtText && !signalLost && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            className="stage-thought-bubble absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-30 pointer-events-none"
          >
            <div
              className="relative px-2.5 py-1.5 max-w-[180px] sm:max-w-[220px] rounded-lg text-[10px] leading-snug text-slate-200"
              style={{
                background: 'rgba(15,18,28,0.88)',
                border: `1px solid ${color}55`,
                boxShadow: `0 4px 20px rgba(0,0,0,0.45), 0 0 12px ${color}25`,
                backdropFilter: 'blur(8px)',
              }}
            >
              <span className="font-mono text-[8px] tracking-widest uppercase block mb-0.5 opacity-60" style={{ color }}>
                thinking
              </span>
              <span className="italic text-slate-300">{thoughtText}</span>
              <span
                className="absolute left-1/2 -bottom-1.5 w-2.5 h-2.5 rotate-45 -translate-x-1/2"
                style={{
                  background: 'rgba(15,18,28,0.88)',
                  borderRight: `1px solid ${color}55`,
                  borderBottom: `1px solid ${color}55`,
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Wants-floor ring */}
      {wantsFloor && !signalLost && (
        <motion.div
          className="absolute -inset-1 rounded-md pointer-events-none z-10"
          style={{ border: `2px solid ${color}` }}
          animate={{ opacity: [0.35, 0.95, 0.35], scale: [1, 1.03, 1] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}

      {/* Flip card for reveal */}
      <div className="stage-tile-flip-scene relative w-full h-full" style={{ perspective: 1000 }}>
        <motion.div
          className="stage-tile-flip-inner relative w-full h-full"
          style={{ transformStyle: 'preserve-3d' }}
          animate={{ rotateY: flipped ? 0 : 180 }}
          transition={{ type: 'spring', stiffness: 120, damping: 16, mass: 0.9 }}
        >
          {/* Front face (revealed / normal) */}
          <div
            className="stage-tile-face stage-tile-face--front absolute inset-0 overflow-hidden rounded-md"
            style={{
              backfaceVisibility: 'hidden',
              boxShadow: edgeGlow,
              border: speaking ? `2px solid ${color}` : `1px solid ${color}66`,
            }}
          >
            <TileBody
              agent={agent}
              color={color}
              avatarSrc={avatarSrc}
              blind={false}
              speaking={speaking}
              listening={listening}
              wantsFloor={wantsFloor}
              urgency={urgency}
              showProvider={revealed || !blind}
              signalLost={signalLost}
              isModerator={isModerator}
            />
          </div>

          {/* Back face (blind / identities hidden) */}
          <div
            className="stage-tile-face stage-tile-face--back absolute inset-0 overflow-hidden rounded-md"
            style={{
              backfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
              boxShadow: edgeGlow,
              border: `1px solid ${color}55`,
            }}
          >
            <TileBody
              agent={agent}
              color={color}
              avatarSrc={avatarSrc}
              blind
              speaking={speaking}
              listening={listening}
              wantsFloor={wantsFloor}
              urgency={urgency}
              showProvider={false}
              signalLost={signalLost}
              isModerator={isModerator}
            />
          </div>
        </motion.div>
      </div>
    </motion.div>
  )
}

function TileBody({
  agent,
  color,
  avatarSrc,
  blind,
  speaking,
  listening,
  wantsFloor,
  urgency,
  showProvider,
  signalLost,
  isModerator,
}: {
  agent: StageAgent
  color: string
  avatarSrc: string
  blind: boolean
  speaking: boolean
  listening: boolean
  wantsFloor: boolean
  urgency: number
  showProvider: boolean
  signalLost: boolean
  isModerator: boolean
}) {
  return (
    <div className="relative w-full h-full bg-[#0c0e14]">
      {/* Camera feed */}
      <div className="absolute inset-0 overflow-hidden">
        {blind ? (
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{
              background: `radial-gradient(ellipse at 50% 40%, ${color}22 0%, #0a0b10 70%)`,
            }}
          >
            <div
              className="stage-blind-silhouette w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center"
              style={{
                background: `linear-gradient(160deg, ${color}33, ${color}11)`,
                border: `2px solid ${color}44`,
                boxShadow: `0 0 30px ${color}22`,
              }}
            >
              <HelpCircle className="w-10 h-10 sm:w-12 sm:h-12 text-slate-400/80" strokeWidth={1.25} />
            </div>
          </div>
        ) : (
          <div className={`absolute inset-0 stage-avatar-breathe ${listening ? 'stage-avatar-sway' : ''}`}>
            <AvatarImage
              src={avatarSrc}
              alt={agent.name}
              className="absolute inset-0 w-full h-full object-cover object-top"
            />
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(180deg, transparent 40%, rgba(0,0,0,0.75) 100%), radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.45) 100%)`,
              }}
            />
          </div>
        )}

        {/* Edge light */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: `inset 0 0 40px ${color}${speaking ? '55' : '22'}`,
          }}
        />

        {/* Urgency meter */}
        {urgency > 1 && !signalLost && (
          <div className="absolute right-1 top-2 bottom-10 w-1 rounded-full bg-black/50 overflow-hidden">
            <motion.div
              className="absolute bottom-0 left-0 right-0 rounded-full"
              style={{ backgroundColor: color, boxShadow: `0 0 6px ${color}` }}
              initial={{ height: '10%' }}
              animate={{ height: `${Math.min(100, urgency * 20)}%` }}
              transition={{ type: 'spring', stiffness: 200, damping: 22 }}
            />
          </div>
        )}

        {/* Blind tag */}
        {blind && (
          <div className="absolute top-2 left-2 z-10">
            <span className="font-mono text-[7px] sm:text-[8px] tracking-[0.14em] uppercase px-1.5 py-0.5 bg-black/70 text-amber-400/90 border border-amber-500/30">
              Identities Hidden
            </span>
          </div>
        )}

        {/* Raised hand chip */}
        <AnimatePresence>
          {wantsFloor && !signalLost && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="absolute top-2 right-2 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-black/75 border"
              style={{ borderColor: `${color}88` }}
            >
              <Hand className="w-3 h-3" style={{ color }} />
              <span className="font-mono text-[8px] tracking-wider uppercase" style={{ color }}>
                Floor
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Moderator badge */}
        {isModerator && !blind && (
          <div className="absolute top-2 left-2 z-10">
            <span
              className="font-mono text-[7px] tracking-[0.16em] uppercase px-1.5 py-0.5 bg-black/70 border"
              style={{ color, borderColor: `${color}55` }}
            >
              Host
            </span>
          </div>
        )}

        {/* Caption strip */}
        <div
          className="absolute bottom-0 left-0 right-0 z-10 px-2 py-1.5 sm:px-2.5 sm:py-2"
          style={{
            background: 'linear-gradient(180deg, transparent, rgba(0,0,0,0.9))',
          }}
        >
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div
                className="font-mono text-[11px] sm:text-xs font-bold tracking-wide uppercase truncate leading-tight"
                style={{
                  color: speaking ? '#fff' : '#e2e8f0',
                  textShadow: speaking ? `0 0 10px ${color}` : undefined,
                }}
              >
                {agent.name}
              </div>
              <div className="font-mono text-[8px] sm:text-[9px] tracking-[0.12em] uppercase text-slate-400 truncate">
                {agent.role}
              </div>
              {showProvider && (agent.provider || agent.model) && (
                <div className="font-mono text-[8px] text-slate-500 truncate mt-0.5">
                  {[agent.provider, agent.model].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
            {speaking && !signalLost && <WaveformBars color={color} />}
          </div>
        </div>

        {/* Signal lost overlay */}
        <AnimatePresence>
          {signalLost && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-20 flex items-center justify-center"
            >
              <div className="stage-noise absolute inset-0 opacity-60" />
              <div className="absolute inset-0 bg-black/50" />
              <div
                className="relative z-10 px-3 py-1.5 border-2 border-red-500/80 rotate-[-8deg]"
                style={{ boxShadow: '0 0 20px rgba(239,68,68,0.4)' }}
              >
                <span className="font-mono text-sm sm:text-base font-bold tracking-[0.25em] text-red-400 uppercase">
                  Signal Lost
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { AgentActivity } from '@/hooks/useWebSocket'
import { resolveAgentAvatar } from '@/lib/agentAvatar'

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
  /** Stagger delay index for reveal flip + idle-float rhythm */
  revealIndex?: number
  /** Non-empty thinking text → a musing bubble */
  thinking?: string | null
  /** Signal-lost departure animation */
  signalLost?: boolean
  /** Larger tile in the panel wall */
  featured?: boolean
}

const DEFAULT_ACTIVITY: AgentActivity = {
  speaking: false,
  signal: 'none',
  urgency: 0,
  wantsFloor: false,
}

/** Slim, warm equalizer under a speaker's name. */
function Equalizer({ color }: { color: string }) {
  return (
    <div className="flex items-end gap-[2.5px] h-3.5" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="stage-waveform-bar block w-[2.5px] rounded-full"
          style={{ backgroundColor: color, animationDelay: `${i * 0.08}s` }}
        />
      ))}
    </div>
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

  const color = agent.color || '#8b93a7'
  const avatarSrc = resolveAgentAvatar(agent.id, agent.avatar_url)
  const floatClass = `stage-float-${revealIndex % 5}`

  // Musing bubble: shown while the parent still passes thinking (pre-content).
  const [muse, setMuse] = useState<string | null>(null)
  useEffect(() => {
    if (thinking && thinking.trim()) {
      const raw = thinking.trim()
      setMuse(raw.length > 130 ? `${raw.slice(0, 130)}…` : raw)
      const t = window.setTimeout(() => setMuse(null), 6000)
      return () => window.clearTimeout(t)
    }
    setMuse(null)
  }, [thinking])

  // Reveal flip (Blind Panel)
  const [flipped, setFlipped] = useState(!blind || revealed)
  useEffect(() => {
    if (blind && !revealed) {
      setFlipped(false)
      return
    }
    const delay = revealed && !blind ? 0 : revealIndex * 200 + 140
    const t = window.setTimeout(() => setFlipped(true), delay)
    return () => window.clearTimeout(t)
  }, [blind, revealed, revealIndex])

  const halo = speaking
    ? `0 0 0 1.5px ${color}dd, 0 14px 50px -8px ${color}66, 0 0 60px -10px ${color}55`
    : wantsFloor
      ? `0 0 0 1.5px ${color}99, 0 10px 34px -12px ${color}44`
      : `0 0 0 1px ${color}33, 0 8px 26px -14px rgba(0,0,0,0.7)`

  // The character physically leans in when speaking / wanting the floor.
  const lift = speaking ? -6 : wantsFloor ? -9 : 0
  const scale = speaking ? 1.02 : wantsFloor ? 1.035 : 1

  return (
    <motion.div
      layout
      className="relative w-full h-full"
      style={{ ['--agent-color' as string]: color }}
      initial={{ opacity: 0, y: 14, scale: 0.94 }}
      animate={{
        opacity: signalLost ? 0.9 : 1,
        y: signalLost ? 0 : lift,
        scale: signalLost ? 0.98 : scale,
      }}
      exit={{ opacity: 0, y: 10, scale: 0.9, transition: { duration: 0.4 } }}
      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
    >
      {/* Musing bubble */}
      <AnimatePresence>
        {muse && !signalLost && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 z-30 pointer-events-none w-max"
          >
            <div
              className="relative px-3 py-2 max-w-[200px] sm:max-w-[240px] rounded-2xl text-[11px] leading-snug"
              style={{
                background: 'rgba(14,16,24,0.9)',
                border: `1px solid ${color}44`,
                boxShadow: `0 8px 30px rgba(0,0,0,0.5)`,
                backdropFilter: 'blur(10px)',
              }}
            >
              <span className="italic text-slate-300/90">{muse}</span>
              <span
                className="absolute left-1/2 -bottom-1 w-2.5 h-2.5 rotate-45 -translate-x-1/2"
                style={{
                  background: 'rgba(14,16,24,0.9)',
                  borderRight: `1px solid ${color}44`,
                  borderBottom: `1px solid ${color}44`,
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Wants-floor pulse — a soft breathing halo, not a neon box */}
      {wantsFloor && !signalLost && (
        <motion.div
          className="absolute -inset-1.5 rounded-[18px] pointer-events-none z-0"
          style={{ boxShadow: `0 0 34px ${color}55` }}
          animate={{ opacity: [0.4, 0.85, 0.4] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}

      <div className="stage-tile-flip-scene relative w-full h-full" style={{ perspective: 1200 }}>
        <motion.div
          className="stage-tile-flip-inner relative w-full h-full"
          style={{ transformStyle: 'preserve-3d' }}
          animate={{ rotateY: flipped ? 0 : 180 }}
          transition={{ type: 'spring', stiffness: 110, damping: 15, mass: 0.9 }}
        >
          {/* Front — the person */}
          <div
            className={`stage-portrait absolute inset-0 ${
              speaking ? 'stage-portrait--speaking' : listening ? 'stage-portrait--listening' : ''
            }`}
            style={{ backfaceVisibility: 'hidden', boxShadow: halo }}
          >
            <PortraitBody
              agent={agent} color={color} avatarSrc={avatarSrc} floatClass={floatClass}
              speaking={speaking} wantsFloor={wantsFloor} urgency={urgency}
              showProvider={revealed || !blind} signalLost={signalLost} isModerator={isModerator}
            />
          </div>

          {/* Back — off the record (Blind Panel) */}
          <div
            className="stage-portrait absolute inset-0"
            style={{
              backfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
              boxShadow: halo,
              background: `radial-gradient(ellipse at 50% 34%, ${color}22 0%, #08090f 68%)`,
            }}
          >
            <MysteryBody color={color} speaking={speaking} />
            {/* base plate keeps layout identical to front */}
            <div className="stage-nameplate absolute bottom-0 left-0 right-0 px-3 pt-6 pb-3">
              <div className="stage-display text-lg leading-none text-slate-200/80">Guest {revealIndex + 1}</div>
              <div className="stage-kicker text-[8px] text-slate-500 mt-1.5">Off the record</div>
            </div>
          </div>
        </motion.div>
      </div>
    </motion.div>
  )
}

function PortraitBody({
  agent, color, avatarSrc, floatClass, speaking, wantsFloor, urgency,
  showProvider, signalLost, isModerator,
}: {
  agent: StageAgent; color: string; avatarSrc: string; floatClass: string
  speaking: boolean; wantsFloor: boolean; urgency: number
  showProvider: boolean; signalLost: boolean; isModerator: boolean
}) {
  return (
    <div className="relative w-full h-full">
      {/* Portrait */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={avatarSrc} alt={agent.name} draggable={false}
           className={`stage-portrait-img ${floatClass}`} />

      {/* Colour wash — ties the person to their accent without a hard edge */}
      <div className="absolute inset-0 pointer-events-none mix-blend-soft-light"
           style={{ background: `linear-gradient(155deg, ${color}66, transparent 55%)` }} />
      <div className="absolute inset-0 pointer-events-none"
           style={{ background: 'linear-gradient(180deg, transparent 45%, rgba(4,5,9,0.5) 100%)' }} />

      {/* Speaking bloom */}
      {speaking && !signalLost && (
        <div className="stage-halo absolute inset-0 pointer-events-none"
             style={{ boxShadow: `inset 0 0 60px -18px ${color}` }} />
      )}

      {/* Host mark — quiet, top-left */}
      {isModerator && (
        <div className="absolute top-2.5 left-3 z-10">
          <span className="stage-kicker text-[8px]" style={{ color: `${color}cc` }}>Host</span>
        </div>
      )}

      {/* Wants the floor — a leaning-in cue, top-right */}
      <AnimatePresence>
        {wantsFloor && !signalLost && (
          <motion.div
            initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
            className="absolute top-2.5 right-3 z-10"
          >
            <span className="stage-kicker text-[8px] px-2 py-1 rounded-full"
                  style={{ color, background: 'rgba(4,5,9,0.55)', border: `1px solid ${color}66` }}>
              Wants in
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Urgency — a quiet rising bar on the right edge */}
      {urgency > 1 && !signalLost && (
        <div className="absolute right-1.5 top-3 bottom-[4.5rem] w-[3px] rounded-full bg-white/10 overflow-hidden z-10">
          <motion.div className="absolute bottom-0 inset-x-0 rounded-full"
                      style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
                      initial={{ height: '12%' }}
                      animate={{ height: `${Math.min(100, urgency * 20)}%` }}
                      transition={{ type: 'spring', stiffness: 180, damping: 20 }} />
        </div>
      )}

      {/* Nameplate — editorial serif name, quiet role */}
      <div className="stage-nameplate absolute bottom-0 left-0 right-0 px-3 pt-6 pb-3 z-10">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="stage-display text-lg sm:text-xl leading-none truncate transition-colors"
                 style={{ color: speaking ? '#fff' : '#e6e9f0',
                          textShadow: speaking ? `0 0 18px ${color}aa` : undefined }}>
              {agent.name}
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400/90 truncate mt-1">
              {agent.role}
            </div>
            {showProvider && (agent.provider || agent.model) && (
              <div className="stage-mono text-[8px] text-slate-500/80 truncate mt-1"
                   style={{ fontFamily: 'var(--stage-mono)' }}>
                {[agent.provider, agent.model].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
          {speaking && !signalLost && <Equalizer color={color} />}
        </div>
      </div>

      {/* Signal lost */}
      <AnimatePresence>
        {signalLost && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      className="absolute inset-0 z-20 flex items-center justify-center">
            <div className="stage-noise absolute inset-0 opacity-50" />
            <div className="absolute inset-0 bg-black/55" />
            <div className="relative z-10 px-3.5 py-1.5 border border-red-500/70 rounded-md rotate-[-6deg]"
                 style={{ boxShadow: '0 0 24px rgba(239,68,68,0.35)' }}>
              <span className="stage-kicker text-xs sm:text-sm text-red-400">Line dropped</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function MysteryBody({ color, speaking }: { color: string; speaking: boolean }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <motion.div
        className="w-24 h-24 rounded-full flex items-center justify-center"
        style={{
          background: `radial-gradient(circle at 40% 35%, ${color}44, ${color}0d)`,
          border: `1px solid ${color}44`,
        }}
        animate={speaking ? { scale: [1, 1.06, 1] } : { scale: 1 }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="stage-display text-4xl text-slate-300/70">?</span>
      </motion.div>
    </div>
  )
}

'use client'

import type { CSSProperties } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Image from 'next/image'
import { Zap, Radio, Mic, MicOff } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import type { AgentActivity, CastAgent } from '@/hooks/useWebSocket'
import { resolveAgentAvatar, isRemoteAvatar } from '@/lib/agentAvatar'

interface Agent {
  id: string
  name: string
  role: string
  color: string
  provider?: string
  model?: string
  avatar_url?: string | null
}

interface AgentSidebarProps {
  agents: Agent[]
  activeAgent: string | null
  agentActivity?: Record<string, AgentActivity>
  blind?: boolean
  cast?: CastAgent[]
}

const DEFAULT_ACTIVITY: AgentActivity = {
  speaking: false,
  signal: 'none',
  urgency: 0,
  wantsFloor: false,
}

export default function AgentSidebar({
  agents,
  activeAgent,
  agentActivity = {},
  blind = false,
  cast = [],
}: AgentSidebarProps) {
  const { theme } = useTheme()

  const count = agents.length
  const headerLabels: Record<string, { title: string; subtitle: string }> = {
    'mission-control': { title: 'CREW STATUS', subtitle: `${count} UNIT${count === 1 ? '' : 'S'} ONLINE` },
    'podcast-studio': { title: 'The Panel', subtitle: "Today's Guests" },
    'cyberpunk': { title: 'OPERATIVES', subtitle: `${count} NODE${count === 1 ? '' : 'S'}` },
    'glass-morphism': { title: 'Panel', subtitle: `${count} AI Expert${count === 1 ? '' : 's'}` },
  }

  const { title, subtitle } = headerLabels[theme] || headerLabels['mission-control']

  // Enrich with cast provider/model; prefer parent-supplied name/avatar (GET /agents customizations)
  const castById = Object.fromEntries(cast.map((c) => [c.agent_id, c]))
  const enrichedAgents: Agent[] = agents.map((a) => {
    const c = castById[a.id]
    if (!c) return a
    return {
      ...a,
      name: a.name || c.name,
      role: a.role || c.role,
      color: a.color || c.color,
      provider: c.provider,
      model: c.model,
      // Prefer parent avatar_url even when null (user reset); only fall back to cast when unset
      avatar_url: a.avatar_url !== undefined ? a.avatar_url : (c.avatar_url ?? null),
    }
  })

  const anyoneSpeaking = enrichedAgents.some(
    (a) => (agentActivity[a.id] || DEFAULT_ACTIVITY).speaking || activeAgent === a.id
  )

  return (
    <aside className="w-44 theme-sidebar border-r border-[var(--theme-border)] flex flex-col">
      {/* Header */}
      <div className={`p-4 border-b border-[var(--theme-border)] relative ${theme === 'mission-control' ? 'mc-panel' : ''}`}>
        {theme === 'mission-control' && (
          <>
            <div className="hex-corner hex-corner-tl" />
            <div className="hex-corner hex-corner-tr" />
          </>
        )}
        {theme === 'cyberpunk' && (
          <div className="corner-accent" />
        )}

        <div className="flex items-center gap-2 mb-1">
          {theme === 'mission-control' && <Radio className="w-4 h-4 text-[var(--theme-accent)]" />}
          {theme === 'cyberpunk' && <Zap className="w-4 h-4 text-[var(--theme-accent)]" />}

          <h2
            className="font-display text-sm font-bold text-[var(--theme-accent)]"
            style={{
              textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
              letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.15em' : 'normal'
            }}
          >
            {title}
          </h2>
        </div>
        <p className="text-[10px] text-[var(--theme-text-dim)] uppercase tracking-wider">
          {subtitle}
        </p>
      </div>

      {/* Agent list */}
      <div className="flex-1 p-3 space-y-3 overflow-y-auto">
        <AnimatePresence mode="popLayout">
          {enrichedAgents.map((agent, index) => {
            const activity = agentActivity[agent.id] || DEFAULT_ACTIVITY
            const isSpeaking = activity.speaking || activeAgent === agent.id
            const isListening = !isSpeaking && anyoneSpeaking
            return (
              <motion.div
                key={agent.id}
                layout
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24, height: 0, marginBottom: 0, transition: { duration: 0.28 } }}
                transition={{ delay: index * 0.05, type: "spring", stiffness: 300 }}
              >
                <AgentCard
                  agent={agent}
                  isActive={isSpeaking}
                  isListening={isListening}
                  activity={activity}
                  blind={blind}
                  theme={theme}
                />
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>

      {/* Status footer */}
      <StatusFooter theme={theme} unitCount={count} />
    </aside>
  )
}

function UrgencyMeter({ urgency, color }: { urgency: number; color: string }) {
  const level = Math.max(0, Math.min(5, Math.round(urgency)))
  if (level <= 1) return null
  return (
    <div className="flex items-end justify-center gap-[2px] mt-1.5 h-3" title={`Urgency ${level}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className="w-[3px] rounded-sm transition-all duration-300"
          style={{
            height: `${4 + i * 2}px`,
            backgroundColor: i <= level ? color : 'var(--theme-border)',
            opacity: i <= level ? 0.5 + (i / level) * 0.5 : 0.35,
          }}
        />
      ))}
    </div>
  )
}

function SignalChip({ signal, color }: { signal: string; color: string }) {
  if (!signal || signal === 'none') return null
  return (
    <span
      className="inline-block mt-1 px-1.5 py-0.5 text-[8px] font-mono tracking-wide uppercase rounded-sm transition-opacity duration-300"
      style={{
        color,
        backgroundColor: `${color}18`,
        border: `1px solid ${color}40`,
      }}
    >
      {signal}
    </span>
  )
}

function ProviderBadge({
  provider,
  blind,
  theme,
}: {
  provider?: string
  blind: boolean
  theme: string
}) {
  if (blind) {
    return (
      <span
        className="inline-flex items-center justify-center mt-1 min-w-[1.25rem] h-4 px-1 text-[9px] font-mono font-bold rounded-sm"
        style={{
          color: 'var(--theme-text-dim)',
          backgroundColor: 'var(--theme-bg)',
          border: '1px solid var(--theme-border)',
        }}
        title="Identity hidden"
      >
        ?
      </span>
    )
  }

  if (!provider) return null

  // Short label for common providers
  const short =
    provider.length > 10
      ? provider.replace(/^(OpenAI|Anthropic|Google|xAI|Meta|Mistral|Cohere)\b.*/i, '$1')
      : provider

  return (
    <span
      className="inline-block mt-1 px-1.5 py-0.5 text-[8px] font-mono tracking-wide rounded-sm max-w-full truncate"
      style={{
        color: theme === 'cyberpunk' ? 'var(--theme-accent-secondary)' : 'var(--theme-text-dim)',
        backgroundColor: 'var(--theme-bg)',
        border: '1px solid var(--theme-border)',
      }}
      title={provider}
    >
      {short}
    </span>
  )
}

function WantsFloorIndicator({ color, active }: { color: string; active: boolean }) {
  if (!active) return null
  return (
    <div
      className="absolute -top-1 -left-1 z-10 flex items-center justify-center w-6 h-6 rounded-full text-[11px] transition-all duration-300"
      style={{
        background: 'var(--theme-card)',
        border: `1.5px solid ${color}`,
        boxShadow: `0 0 0 0 ${color}`,
        animation: 'wants-floor-pulse 1.4s ease-out infinite',
      }}
      title="Wants the floor"
    >
      ✋
    </div>
  )
}

function AgentCard({
  agent,
  isActive,
  isListening,
  activity,
  blind,
  theme,
}: {
  agent: Agent
  isActive: boolean
  isListening: boolean
  activity: AgentActivity
  blind: boolean
  theme: string
}) {
  const avatarSrc = resolveAgentAvatar(agent.id, agent.avatar_url)
  const avatarRemote = isRemoteAvatar(avatarSrc)

  const wantsFloor = activity.wantsFloor && !isActive
  const listeningOpacity = isListening ? 0.55 : 1
  const speakingGlow = isActive
    ? `0 0 18px ${agent.color}50, 0 0 4px ${agent.color}30`
    : wantsFloor
      ? `0 0 10px ${agent.color}25`
      : undefined

  const avatarFilter = isActive ? 'none' : isListening ? 'grayscale(40%)' : 'grayscale(50%)'
  const avatarOpacity = isActive ? 1 : isListening ? 0.65 : 0.7

  // Cyberpunk: hexagonal avatar
  if (theme === 'cyberpunk') {
    return (
      <motion.div
        animate={{ scale: isActive ? 1.02 : 1 }}
        className="relative p-3 transition-all duration-300 cursor-pointer"
        style={{
          ['--agent-color' as string]: agent.color,
          background: isActive ? 'var(--theme-card)' : 'var(--theme-panel)',
          border: `1px solid ${isActive ? agent.color : wantsFloor ? agent.color : 'var(--theme-border)'}`,
          boxShadow: speakingGlow || (isActive ? `0 0 20px ${agent.color}40, inset 0 0 20px ${agent.color}10` : undefined),
          opacity: listeningOpacity,
        }}
      >
        <div className="corner-accent" />
        <WantsFloorIndicator color={agent.color} active={wantsFloor} />

        {/* Hexagonal avatar */}
        <div className="relative mx-auto mb-2">
          <div
            className={`hex-avatar w-16 h-[72px] mx-auto transition-all duration-300 ${isActive ? 'hex-avatar-glow' : ''} ${wantsFloor ? 'ring-pulse-wrap' : ''}`}
            style={{
              ['--agent-color' as string]: agent.color,
              background: isActive ? `linear-gradient(135deg, ${agent.color}, ${agent.color}80)` : 'var(--theme-border)',
              outline: wantsFloor ? `2px solid ${agent.color}` : undefined,
              outlineOffset: wantsFloor ? '2px' : undefined,
            }}
          >
            <div
              className="absolute inset-[3px] bg-[var(--theme-bg)]"
              style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }}
            >
              <AgentAvatarImg
                src={avatarSrc}
                alt={agent.name}
                remote={avatarRemote}
                className="object-cover object-top transition-all duration-300"
                style={{
                  clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)',
                  filter: avatarFilter,
                  opacity: avatarOpacity,
                }}
              />
            </div>
          </div>

          {/* Status badge */}
          <div
            className="status-badge absolute -bottom-1 left-1/2 -translate-x-1/2 transition-colors duration-300"
            style={{
              background: isActive ? agent.color : isListening ? 'var(--theme-border)' : 'var(--theme-card)',
              border: `1px solid ${isActive ? agent.color : 'var(--theme-border)'}`,
              color: isActive ? 'black' : 'var(--theme-text-dim)'
            }}
          >
            {isActive ? 'ACTIVE' : isListening ? 'LISTEN' : 'STANDBY'}
          </div>
        </div>

        <p
          className="text-center text-xs font-display font-bold tracking-widest uppercase transition-colors duration-300"
          style={{ color: isActive ? agent.color : 'var(--theme-text)', textShadow: isActive ? `0 0 10px ${agent.color}` : undefined }}
        >
          {agent.name}
        </p>
        <p className="text-center text-[10px] text-[var(--theme-text-dim)] font-mono">
          [{agent.role.toUpperCase()}]
        </p>

        <div className="flex flex-col items-center">
          <ProviderBadge provider={agent.provider} blind={blind} theme={theme} />
          <SignalChip signal={activity.signal} color={agent.color} />
          <UrgencyMeter urgency={activity.urgency} color={agent.color} />
        </div>

        {/* Power bar */}
        <div className="mt-2 h-1 bg-[var(--theme-bg)] relative overflow-hidden">
          <motion.div
            className="h-full"
            style={{ backgroundColor: agent.color, boxShadow: isActive ? `0 0 10px ${agent.color}` : undefined }}
            animate={{ width: isActive ? '100%' : isListening ? '55%' : '40%' }}
            transition={{ duration: 0.3 }}
          />
        </div>
      </motion.div>
    )
  }

  // Podcast Studio: golden frames with waveforms
  if (theme === 'podcast-studio') {
    return (
      <motion.div
        animate={{ scale: isActive ? 1.02 : 1 }}
        className="theme-card p-3 cursor-pointer relative transition-all duration-300"
        style={{
          ['--agent-color' as string]: agent.color,
          boxShadow: speakingGlow || (isActive ? `0 4px 20px ${agent.color}30` : undefined),
          opacity: listeningOpacity,
          outline: wantsFloor ? `1px solid ${agent.color}80` : undefined,
        }}
      >
        <WantsFloorIndicator color={agent.color} active={wantsFloor} />
        <div className="relative mx-auto mb-3">
          <div
            className="rounded-full p-[3px] transition-all duration-300"
            style={{
              background: isActive
                ? `linear-gradient(135deg, ${agent.color}, var(--theme-accent))`
                : wantsFloor
                  ? agent.color
                  : 'var(--theme-border)',
            }}
          >
            <div className="w-16 h-16 rounded-full overflow-hidden bg-[var(--theme-bg)] relative">
              <AgentAvatarImg
                src={avatarSrc}
                alt={agent.name}
                remote={avatarRemote}
                className="object-cover object-top transition-all duration-300"
                style={{
                  filter: isListening && !isActive ? 'grayscale(25%)' : 'none',
                  opacity: isListening && !isActive ? 0.75 : 1,
                }}
              />
            </div>
          </div>

          {isActive && (
            <>
              <div className="speaking-ring" style={{ borderColor: agent.color }} />
              <div className="speaking-ring" style={{ borderColor: agent.color, animationDelay: '0.5s' }} />
            </>
          )}

          {wantsFloor && !isActive && (
            <>
              <div className="speaking-ring" style={{ borderColor: agent.color, opacity: 0.6 }} />
            </>
          )}

          {/* Mic indicator */}
          <div
            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center transition-colors duration-300"
            style={{
              background: isActive ? 'var(--theme-danger)' : isListening ? 'var(--theme-border)' : 'var(--theme-card)',
              border: `1px solid ${isActive ? 'transparent' : 'var(--theme-border)'}`,
            }}
          >
            {isActive ? (
              <Mic className="w-3 h-3 text-white" />
            ) : (
              <MicOff className="w-3 h-3 text-[var(--theme-text-dim)]" />
            )}
          </div>
        </div>

        <p
          className="text-center font-display text-sm font-semibold transition-colors duration-300"
          style={{ color: isActive ? agent.color : 'var(--theme-text)' }}
        >
          {agent.name}
        </p>
        <p className="text-center text-[10px] text-[var(--theme-text-dim)] uppercase tracking-wider">
          {agent.role}
        </p>

        <div className="flex flex-col items-center">
          <ProviderBadge provider={agent.provider} blind={blind} theme={theme} />
          <SignalChip signal={activity.signal} color={agent.color} />
          <UrgencyMeter urgency={activity.urgency} color={agent.color} />
        </div>

        {isActive && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="waveform justify-center mt-2"
          >
            {[...Array(5)].map((_, i) => (
              <div key={i} className="waveform-bar" style={{ backgroundColor: agent.color }} />
            ))}
          </motion.div>
        )}
      </motion.div>
    )
  }

  // Mission Control / Glass / default: hex corners with TX indicator
  return (
    <motion.div
      animate={{ scale: isActive ? 1.02 : 1 }}
      className="mc-panel p-3 cursor-pointer relative transition-all duration-300"
      style={{
        ['--agent-color' as string]: agent.color,
        borderColor: isActive ? agent.color : wantsFloor ? agent.color : 'var(--theme-border)',
        boxShadow: speakingGlow || (isActive ? `0 0 20px ${agent.color}30` : undefined),
        opacity: listeningOpacity,
      }}
    >
      <div className="hex-corner hex-corner-tl" style={{ borderColor: isActive || wantsFloor ? agent.color : undefined }} />
      <div className="hex-corner hex-corner-br" style={{ borderColor: isActive || wantsFloor ? agent.color : undefined }} />

      <WantsFloorIndicator color={agent.color} active={wantsFloor} />
      {isActive && <div className="tx-indicator">TX</div>}

      <div className="relative mx-auto mb-2">
        <div
          className="w-14 h-14 rounded-full overflow-hidden border-2 mx-auto relative transition-all duration-300"
          style={{
            borderColor: isActive ? agent.color : wantsFloor ? agent.color : 'var(--theme-border)',
            boxShadow: isActive ? `0 0 15px ${agent.color}40` : wantsFloor ? `0 0 8px ${agent.color}30` : undefined,
          }}
        >
          <AgentAvatarImg
            src={avatarSrc}
            alt={agent.name}
            remote={avatarRemote}
            className="object-cover object-top transition-all duration-300"
            style={{
              filter: isListening && !isActive ? 'grayscale(20%)' : 'none',
              opacity: isListening && !isActive ? 0.75 : 1,
            }}
          />
        </div>

        {isActive && <div className="avatar-ring" style={{ borderColor: agent.color }} />}
        {wantsFloor && !isActive && (
          <div
            className="avatar-ring"
            style={{ borderColor: agent.color, opacity: 0.7, animationDuration: '1.4s' }}
          />
        )}

        {/* Status dot */}
        <div
          className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[var(--theme-panel)] transition-colors duration-300 ${isActive || wantsFloor ? 'status-pulse' : ''}`}
          style={{
            backgroundColor: isActive
              ? agent.color
              : isListening
                ? 'var(--theme-accent-secondary)'
                : 'var(--theme-success)',
          }}
        />
      </div>

      <p
        className="text-center text-xs font-display font-bold tracking-wider uppercase transition-colors duration-300"
        style={{ color: isActive ? agent.color : 'var(--theme-text)' }}
      >
        {agent.name}
      </p>
      <p className="text-center text-[9px] text-[var(--theme-text-dim)] font-mono tracking-wide">
        {agent.role.toUpperCase()}
      </p>

      <div className="flex flex-col items-center">
        <ProviderBadge provider={agent.provider} blind={blind} theme={theme} />
        <SignalChip signal={activity.signal} color={agent.color} />
        <UrgencyMeter urgency={activity.urgency} color={agent.color} />
      </div>

      {isActive && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-2 text-center"
        >
          <span
            className="px-2 py-0.5 text-[8px] font-display tracking-widest text-black"
            style={{ backgroundColor: agent.color }}
          >
            TRANSMITTING
          </span>
        </motion.div>
      )}
      {isListening && !isActive && (
        <div className="mt-1.5 text-center">
          <span className="text-[8px] font-mono tracking-wider text-[var(--theme-text-dim)] uppercase">
            Listening
          </span>
        </div>
      )}
    </motion.div>
  )
}

/** next/image for local builtins; plain img for remote API avatars (no domain config needed). */
function AgentAvatarImg({
  src,
  alt,
  remote,
  className,
  style,
}: {
  src: string
  alt: string
  remote: boolean
  className?: string
  style?: CSSProperties
}) {
  if (remote) {
    return (
      <img
        src={src}
        alt={alt}
        className={className}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          ...style,
        }}
      />
    )
  }
  return (
    <Image
      src={src}
      alt={alt}
      fill
      className={className}
      style={style}
    />
  )
}

function StatusFooter({ theme, unitCount }: { theme: string; unitCount: number }) {
  if (theme === 'podcast-studio') {
    return (
      <div className="p-3 border-t border-[var(--theme-border)] bg-[var(--theme-panel)]">
        <div className="on-air justify-center">
          <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
          ON AIR
        </div>
      </div>
    )
  }

  if (theme === 'cyberpunk') {
    return (
      <div className="p-3 border-t border-[var(--theme-border)] bg-[var(--theme-panel)]">
        <div className="flex items-center justify-between text-[10px] font-mono">
          <span className="neon-text-cyan">● ONLINE</span>
          <span className="text-[var(--theme-accent)]">{unitCount} UNIT{unitCount === 1 ? '' : 'S'}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="p-3 border-t border-[var(--theme-border)] bg-[var(--theme-panel)]">
      <div className="flex items-center justify-center gap-2">
        <div className="status-online status-pulse" />
        <span className="text-[10px] text-[var(--theme-text-dim)] font-mono tracking-wider">
          {theme === 'mission-control' ? 'ALL SYSTEMS NOMINAL' : 'All Online'}
        </span>
      </div>
    </div>
  )
}

'use client'

import type { CSSProperties } from 'react'
import { motion } from 'framer-motion'
import Image from 'next/image'
import { Cpu, Mic, Zap, Radio } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { resolveAgentAvatar, isRemoteAvatar } from '@/lib/agentAvatar'

interface Agent {
  id: string
  name: string
  role: string
  color: string
  avatar_url?: string | null
}

interface TypingIndicatorProps {
  activeAgent: string | null
  agents: Agent[]
}

function TypingAvatar({
  src,
  alt,
  className,
  style,
}: {
  src: string
  alt: string
  className?: string
  style?: CSSProperties
}) {
  if (isRemoteAvatar(src)) {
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
  return <Image src={src} alt={alt} fill className={className} style={style} />
}

export default function TypingIndicator({ activeAgent, agents }: TypingIndicatorProps) {
  const { theme } = useTheme()
  const agent = agents.find(a => a.id === activeAgent)
  const color = agent?.color || 'var(--theme-accent)'
  // Prefer live agent name (may be custom); never invent by capitalizing id
  const name = agent?.name || 'System'
  const avatarSrc = activeAgent ? resolveAgentAvatar(activeAgent, agent?.avatar_url) : ''

  // Cyberpunk style
  if (theme === 'cyberpunk') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        className="flex items-center gap-4"
      >
        <div className="relative">
          <div 
            className="hex-avatar hex-avatar-glow w-12 h-14"
            style={{ ['--agent-color' as string]: color, background: `linear-gradient(135deg, ${color}, ${color}60)` }}
          >
            <div 
              className="absolute inset-[2px] bg-[var(--theme-bg)]"
              style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }}
            >
              {activeAgent && avatarSrc ? (
                <TypingAvatar src={avatarSrc} alt={name} className="object-cover" style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }} />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-display text-sm" style={{ color }}>{name[0]}</div>
              )}
            </div>
          </div>
          <motion.div
            className="absolute -bottom-1 -right-1 w-5 h-5 flex items-center justify-center"
            style={{ backgroundColor: color }}
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          >
            <Cpu className="w-3 h-3 text-black" />
          </motion.div>
        </div>
        
        <div className="flex-1 max-w-md relative corner-accent p-4" style={{ background: 'var(--theme-panel)', border: `1px solid ${color}`, boxShadow: `0 0 20px ${color}30` }}>
          <div className="flex items-center gap-3 mb-3" style={{ borderBottom: `1px solid ${color}40`, paddingBottom: '0.5rem' }}>
            <Zap className="w-4 h-4" style={{ color }} />
            <span className="text-xs font-display tracking-widest uppercase neon-text-pink">{name} PROCESSING</span>
          </div>
          <div className="data-stream justify-center">
            {[...Array(8)].map((_, i) => (
              <motion.div
                key={i}
                className="data-bar"
                style={{ backgroundColor: color }}
                animate={{ height: ['8px', `${15 + Math.random() * 20}px`, '8px'] }}
                transition={{ duration: 0.3 + Math.random() * 0.3, repeat: Infinity, delay: i * 0.05 }}
              />
            ))}
          </div>
          <div className="mt-3 h-1 bg-[var(--theme-bg)]">
            <motion.div className="h-full" style={{ backgroundColor: color }} animate={{ width: ['0%', '100%'] }} transition={{ duration: 2, repeat: Infinity }} />
          </div>
        </div>
      </motion.div>
    )
  }

  // Podcast Studio style
  if (theme === 'podcast-studio') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        className="flex items-center gap-4"
      >
        <div className="relative">
          <div className="rounded-full p-[3px]" style={{ background: `linear-gradient(135deg, ${color}, var(--theme-accent))` }}>
            <div className="w-12 h-12 rounded-full overflow-hidden bg-[var(--theme-bg)] relative">
              {activeAgent && avatarSrc ? (
                <TypingAvatar src={avatarSrc} alt={name} className="object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-display" style={{ backgroundColor: `${color}20`, color }}>{name[0]}</div>
              )}
            </div>
          </div>
          <div className="speaking-ring" style={{ borderColor: color }} />
          <div className="speaking-ring" style={{ borderColor: color, animationDelay: '0.5s' }} />
          <motion.div
            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[var(--theme-danger)] flex items-center justify-center"
            animate={{ scale: [1, 1.2, 1] }}
            transition={{ duration: 0.5, repeat: Infinity }}
          >
            <Mic className="w-3 h-3 text-white" />
          </motion.div>
        </div>
        
        <div className="theme-panel flex-1 max-w-sm overflow-hidden">
          <div className="px-4 py-2 border-b border-[var(--theme-border)]" style={{ background: `linear-gradient(90deg, ${color}15, transparent)` }}>
            <span className="font-display text-sm font-semibold" style={{ color }}>{name}</span>
            <span className="text-xs text-[var(--theme-text-dim)] ml-2">is speaking...</span>
          </div>
          <div className="p-4 flex items-center justify-between">
            <div className="waveform flex-1 justify-center" style={{ height: '32px' }}>
              {[...Array(10)].map((_, i) => (
                <motion.div key={i} className="waveform-bar" style={{ backgroundColor: color }} animate={{ height: ['12px', `${24 + Math.random() * 16}px`, '12px'] }} transition={{ duration: 0.4 + Math.random() * 0.3, repeat: Infinity, delay: i * 0.05 }} />
              ))}
            </div>
            <div className="on-air ml-4"><span className="w-2 h-2 rounded-full bg-white animate-pulse" />LIVE</div>
          </div>
        </div>
      </motion.div>
    )
  }

  // Mission Control & Glass style
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="flex items-center gap-3"
    >
      <div className="relative">
        <div 
          className="w-10 h-10 rounded-full overflow-hidden border-2 relative"
          style={{ borderColor: color, boxShadow: `0 0 15px ${color}40` }}
        >
          {activeAgent && avatarSrc ? (
            <TypingAvatar src={avatarSrc} alt={name} className="object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-sm font-semibold" style={{ backgroundColor: color, color: 'var(--theme-bg)' }}>{name[0]}</div>
          )}
        </div>
        <div className="avatar-ring" style={{ borderColor: color }} />
      </div>
      
      <div className={`theme-panel px-4 py-3 flex items-center gap-3 ${theme === 'mission-control' ? 'mc-panel' : ''}`}>
        {theme === 'mission-control' && (
          <>
            <div className="hex-corner hex-corner-tl" style={{ borderColor: `${color}60` }} />
            <div className="hex-corner hex-corner-br" style={{ borderColor: `${color}60` }} />
            <Radio className="w-4 h-4" style={{ color }} />
          </>
        )}
        
        <span className="text-sm">
          <span className={`font-semibold ${theme === 'mission-control' ? 'font-display tracking-wider uppercase' : ''}`} style={{ color }}>{name}</span>
          <span className="text-[var(--theme-text-dim)] ml-2">
            {theme === 'mission-control' ? 'TRANSMITTING...' : 'is typing'}
          </span>
        </span>
        
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="typing-dot"
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  )
}

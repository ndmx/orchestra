'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import Image from 'next/image'
import { Sparkles, Terminal, Quote, Zap, Copy, Check } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'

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

interface Agent {
  id: string
  name: string
  role: string
  color: string
}

interface ChatMessageProps {
  message: Message
  agents: Agent[]
}

export default function ChatMessage({ message, agents }: ChatMessageProps) {
  const { theme } = useTheme()

  if (message.type === 'system') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        className="flex justify-center py-1"
      >
        <p
          className="text-[11px] font-mono text-[var(--theme-text-dim)] px-3 py-1 rounded-full"
          style={{
            background: 'color-mix(in srgb, var(--theme-border) 45%, transparent)',
            border: '1px solid var(--theme-border)',
            letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.04em' : 'normal',
          }}
        >
          {message.content}
        </p>
      </motion.div>
    )
  }

  const isUser = message.type === 'user'
  const agent = agents.find(a => a.id === message.agentId)
  const color = isUser ? 'var(--theme-accent)' : agent?.color || 'var(--theme-text-dim)'
  const hasThinking = !isUser && message.thinking && message.thinking.trim()
  const isStreaming = message.isStreaming
  
  const agentImages: Record<string, string> = {
    alex: '/agents/agent_alex.png',
    pat: '/agents/agent_pat.png',
    elena: '/agents/agent_elena.png',
    rico: '/agents/agent_rico.png',
    leo: '/agents/agent_leo.png',
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
      className={`flex gap-4 ${isUser ? 'flex-row-reverse' : ''}`}
    >
      {/* Avatar */}
      <div className="flex-shrink-0 mt-1">
        {isUser ? (
          <UserAvatar theme={theme} color={color} />
        ) : (
          <AgentAvatar 
            agentId={message.agentId || ''} 
            agentName={message.agentName || ''} 
            color={color} 
            isStreaming={isStreaming || false}
            theme={theme}
            agentImages={agentImages}
          />
        )}
      </div>
      
      {/* Content */}
      <div className={`flex-1 max-w-[80%] ${isUser ? 'items-end' : ''}`}>
        {/* Agent header */}
        {!isUser && (
          <AgentHeader 
            name={message.agentName || ''} 
            role={message.agentRole || ''} 
            signal={message.signal}
            color={color}
            theme={theme}
          />
        )}
        
        {isUser ? (
          <UserMessage content={message.content} theme={theme} />
        ) : (
          <AgentMessage 
            content={message.content}
            thinking={message.thinking}
            hasThinking={!!hasThinking}
            isStreaming={isStreaming || false}
            timestamp={message.timestamp}
            color={color}
            theme={theme}
            agentName={message.agentName || 'Agent'}
          />
        )}
      </div>
    </motion.div>
  )
}

function UserAvatar({ theme, color }: { theme: string; color: string }) {
  if (theme === 'cyberpunk') {
    return (
      <div 
        className="hex-avatar w-12 h-14 flex items-center justify-center font-display text-sm font-bold"
        style={{ 
          background: `linear-gradient(135deg, ${color}, var(--theme-accent-secondary))`,
          ['--agent-color' as string]: color
        }}
      >
        <div 
          className="absolute inset-[2px] bg-[var(--theme-bg)] flex items-center justify-center"
          style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }}
        >
          <span className="neon-text-cyan text-xs">USR</span>
        </div>
      </div>
    )
  }
  
  return (
    <div 
      className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold"
      style={{ 
        backgroundColor: color, 
        color: 'var(--theme-bg)',
        boxShadow: theme === 'mission-control' ? `0 0 15px ${color}50` : undefined
      }}
    >
      You
    </div>
  )
}

function AgentAvatar({ agentId, agentName, color, isStreaming, theme, agentImages }: {
  agentId: string
  agentName: string
  color: string
  isStreaming: boolean
  theme: string
  agentImages: Record<string, string>
}) {
  if (theme === 'cyberpunk') {
    return (
      <div className="relative">
        <div 
          className={`hex-avatar w-12 h-14 ${isStreaming ? 'hex-avatar-glow' : ''}`}
          style={{ 
            ['--agent-color' as string]: color,
            background: `linear-gradient(135deg, ${color}, ${color}60)`
          }}
        >
          <div 
            className="absolute inset-[2px] bg-[var(--theme-bg)]"
            style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }}
          >
            <Image
              src={agentImages[agentId] || '/agents/agent_alex.png'}
              alt={agentName}
              fill
              className="object-cover object-top"
              style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }}
            />
          </div>
        </div>
        {isStreaming && (
          <motion.div
            className="absolute -bottom-1 -right-1 w-5 h-5 flex items-center justify-center"
            style={{ backgroundColor: color }}
            animate={{ scale: [1, 1.2, 1] }}
            transition={{ duration: 0.5, repeat: Infinity }}
          >
            <Zap className="w-3 h-3 text-black" />
          </motion.div>
        )}
      </div>
    )
  }
  
  return (
    <div className="relative">
        <div 
          className="w-10 h-10 rounded-full overflow-hidden border-2 relative"
          style={{ 
            borderColor: isStreaming ? color : 'var(--theme-border)',
            boxShadow: isStreaming ? `0 0 15px ${color}40` : undefined
          }}
        >
          <Image
            src={agentImages[agentId] || '/agents/agent_alex.png'}
            alt={agentName}
            fill
            className="object-cover object-top"
          />
        </div>
      {isStreaming && <div className="avatar-ring" style={{ borderColor: color }} />}
    </div>
  )
}

function AgentHeader({ name, role, signal, color, theme }: {
  name: string
  role: string
  signal?: string
  color: string
  theme: string
}) {
  return (
    <div className="flex items-center gap-2 mb-1.5 ml-1">
      <span 
        className={`font-display text-sm font-semibold ${theme === 'cyberpunk' || theme === 'mission-control' ? 'tracking-wider uppercase' : ''}`}
        style={{ 
          color,
          textShadow: theme === 'cyberpunk' ? `0 0 10px ${color}` : undefined
        }}
      >
        {name}
      </span>
      <span className="text-xs text-[var(--theme-text-dim)]">
        {theme === 'cyberpunk' ? `[${role.toUpperCase()}]` : role}
      </span>
      {signal && signal !== 'none' && (
        <SignalBadge signal={signal} color={color} theme={theme} />
      )}
    </div>
  )
}

function UserMessage({ content, theme }: { content: string; theme: string }) {
  const [copied, setCopied] = useState(false)
  
  const handleCopy = async () => {
    await navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  
  if (theme === 'cyberpunk') {
    return (
      <div 
        className="inline-block px-4 py-3 relative ml-auto corner-accent group"
        style={{ 
          backgroundColor: 'var(--theme-card)',
          border: '1px solid var(--theme-accent-secondary)',
          boxShadow: '0 0 20px var(--theme-accent-secondary)20'
        }}
      >
        <button
          onClick={handleCopy}
          className="absolute top-2 right-2 p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
          title="Copy message"
        >
          {copied ? (
            <Check className="w-3 h-3 text-[var(--theme-success)]" />
          ) : (
            <Copy className="w-3 h-3 text-[var(--theme-text-dim)]" />
          )}
        </button>
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-[var(--theme-text)] pr-6">
          {content}
        </p>
      </div>
    )
  }
  
  return (
    <div 
      className="message-user inline-block ml-auto relative group"
      style={{ boxShadow: theme === 'mission-control' ? '0 0 20px var(--theme-accent)30' : undefined }}
    >
      <button
        onClick={handleCopy}
        className="absolute top-2 right-2 p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
        title="Copy message"
      >
        {copied ? (
          <Check className="w-3 h-3 text-[var(--theme-success)]" />
        ) : (
          <Copy className="w-3 h-3 text-[var(--theme-text-dim)]" />
        )}
      </button>
      <p className="text-sm leading-relaxed whitespace-pre-wrap pr-6">
        {content}
      </p>
    </div>
  )
}

function AgentMessage({ content, thinking, hasThinking, isStreaming, timestamp, color, theme, agentName }: {
  content: string
  thinking?: string
  hasThinking: boolean
  isStreaming: boolean
  timestamp: string
  color: string
  theme: string
  agentName: string
}) {
  const [copied, setCopied] = useState(false)
  
  const handleCopy = async () => {
    const textToCopy = hasThinking && thinking 
      ? `[${agentName} - Thinking]\n${thinking}\n\n[${agentName} - Response]\n${content}`
      : `[${agentName}]\n${content}`
    
    await navigator.clipboard.writeText(textToCopy)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  
  return (
    <div className="flex gap-3 group">
      {/* Thinking panel */}
      {hasThinking && (
        <div className="w-1/3 min-w-[160px]">
          <ThinkingPanel thinking={thinking || ''} color={color} theme={theme} />
        </div>
      )}
      
      {/* Main message */}
      <div className={hasThinking ? 'w-2/3' : 'w-full'}>
        <div 
          className={`message-agent relative ${theme === 'cyberpunk' ? 'corner-accent' : ''} ${theme === 'podcast-studio' ? 'quote-decoration' : ''}`}
          style={{ ['--agent-color' as string]: color }}
        >
          {theme === 'mission-control' && (
            <div className="hex-corner hex-corner-tl" style={{ borderColor: `${color}60` }} />
          )}
          
          {theme === 'podcast-studio' && (
            <Quote className="absolute top-3 right-3 w-5 h-5 opacity-20" style={{ color }} />
          )}
          
          {/* Copy button */}
          <button
            onClick={handleCopy}
            className="absolute top-2 right-2 p-1.5 rounded opacity-0 group-hover:opacity-100 transition-opacity hover:bg-[var(--theme-bg)]"
            title="Copy message"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[var(--theme-success)]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[var(--theme-text-dim)]" />
            )}
          </button>
          
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap text-[var(--theme-text)] pr-8">
            {content}
            {isStreaming && <span className="streaming-cursor" style={{ backgroundColor: color }} />}
          </p>
          
          {/* Footer */}
          <div className="mt-3 pt-2 border-t border-[var(--theme-border)] flex items-center justify-between">
            <span className="text-[11px] text-[var(--theme-text-dim)] font-mono">
              {formatTime(timestamp)}
            </span>
            {isStreaming && <StreamingIndicator color={color} theme={theme} />}
          </div>
        </div>
      </div>
    </div>
  )
}

function ThinkingPanel({ thinking, color, theme }: { thinking: string; color: string; theme: string }) {
  const icons: Record<string, typeof Terminal> = {
    'mission-control': Terminal,
    'cyberpunk': Terminal,
    'podcast-studio': Sparkles,
    'glass-morphism': Sparkles,
  }
  const Icon = icons[theme] || Sparkles
  
  const labels: Record<string, string> = {
    'mission-control': 'NEURAL PROCESS',
    'cyberpunk': '> SYS.PROC',
    'podcast-studio': 'Producer Notes',
    'glass-morphism': 'Thinking',
  }
  
  return (
    <div 
      className="thinking-panel h-full"
      style={{ 
        color: theme === 'mission-control' || theme === 'cyberpunk' ? color : undefined,
        textShadow: theme === 'cyberpunk' ? `0 0 5px ${color}` : undefined
      }}
    >
      <div className="flex items-center gap-1.5 mb-2">
        <Icon className="w-3 h-3" style={{ color }} />
        <span 
          className={`text-[10px] font-semibold uppercase tracking-wider`}
          style={{ color }}
        >
          {labels[theme]}
        </span>
      </div>
      <p className={`leading-relaxed ${theme === 'podcast-studio' ? 'italic' : ''}`}>
        {thinking}
      </p>
    </div>
  )
}

function StreamingIndicator({ color, theme }: { color: string; theme: string }) {
  if (theme === 'cyberpunk') {
    return (
      <div className="data-stream">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="data-bar" style={{ backgroundColor: color }} />
        ))}
      </div>
    )
  }
  
  if (theme === 'podcast-studio') {
    return (
      <div className="waveform">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="waveform-bar" style={{ backgroundColor: color, width: '2px' }} />
        ))}
      </div>
    )
  }
  
  return (
    <div className="flex gap-1">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className="w-1.5 h-1.5 rounded-full"
          style={{ backgroundColor: color }}
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
        />
      ))}
    </div>
  )
}

function SignalBadge({ signal, color, theme }: { signal: string; color: string; theme: string }) {
  const labels: Record<string, string> = {
    react: '💬', push: '⚡', build: '🔨', ground: '🎯', pivot: '↩', land: '✅',
    agreement: '✓', disagreement: '↔',
  }
  
  if (theme === 'cyberpunk') {
    return (
      <span 
        className="px-2 py-0.5 text-[9px] font-display tracking-widest uppercase"
        style={{ border: `1px solid ${color}`, color, backgroundColor: `${color}15` }}
      >
        {signal.toUpperCase()}
      </span>
    )
  }
  
  return (
    <span className="px-2 py-0.5 text-[10px] rounded-full bg-[var(--theme-panel)] border border-[var(--theme-border)]" style={{ color }}>
      {labels[signal] || signal}
    </span>
  )
}

function formatTime(timestamp: string): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

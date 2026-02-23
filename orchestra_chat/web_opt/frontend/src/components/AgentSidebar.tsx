'use client'

import { motion } from 'framer-motion'
import Image from 'next/image'
import { Zap, Radio, Mic, MicOff } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'

interface Agent {
  id: string
  name: string
  role: string
  color: string
}

interface AgentSidebarProps {
  agents: Agent[]
  activeAgent: string | null
}

export default function AgentSidebar({ agents, activeAgent }: AgentSidebarProps) {
  const { theme } = useTheme()
  
  const headerLabels: Record<string, { title: string; subtitle: string }> = {
    'mission-control': { title: 'CREW STATUS', subtitle: '5 UNITS ONLINE' },
    'podcast-studio': { title: 'The Panel', subtitle: "Today's Guests" },
    'cyberpunk': { title: 'OPERATIVES', subtitle: '5 NODES' },
    'glass-morphism': { title: 'Panel', subtitle: '5 AI Experts' },
  }

  const { title, subtitle } = headerLabels[theme] || headerLabels['mission-control']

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
        {agents.map((agent, index) => (
          <motion.div
            key={agent.id}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: index * 0.05, type: "spring", stiffness: 300 }}
          >
            <AgentCard agent={agent} isActive={activeAgent === agent.id} theme={theme} />
          </motion.div>
        ))}
      </div>
      
      {/* Status footer */}
      <StatusFooter theme={theme} />
    </aside>
  )
}

function AgentCard({ agent, isActive, theme }: { agent: Agent; isActive: boolean; theme: string }) {
  const agentImages: Record<string, string> = {
    alex: '/agents/agent_alex.png',
    pat: '/agents/agent_pat.png',
    elena: '/agents/agent_elena.png',
    rico: '/agents/agent_rico.png',
    leo: '/agents/agent_leo.png',
  }

  // Cyberpunk: hexagonal avatar
  if (theme === 'cyberpunk') {
    return (
      <motion.div
        animate={{ scale: isActive ? 1.02 : 1 }}
        className="relative p-3 transition-all cursor-pointer"
        style={{
          ['--agent-color' as string]: agent.color,
          background: isActive ? 'var(--theme-card)' : 'var(--theme-panel)',
          border: `1px solid ${isActive ? agent.color : 'var(--theme-border)'}`,
          boxShadow: isActive ? `0 0 20px ${agent.color}40, inset 0 0 20px ${agent.color}10` : undefined
        }}
      >
        <div className="corner-accent" />
        
        {/* Hexagonal avatar */}
        <div className="relative mx-auto mb-2">
          <div 
            className={`hex-avatar w-16 h-[72px] mx-auto ${isActive ? 'hex-avatar-glow' : ''}`}
            style={{ 
              ['--agent-color' as string]: agent.color,
              background: isActive ? `linear-gradient(135deg, ${agent.color}, ${agent.color}80)` : 'var(--theme-border)'
            }}
          >
            <div 
              className="absolute inset-[3px] bg-[var(--theme-bg)]"
              style={{ clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' }}
            >
              <Image
                src={agentImages[agent.id] || '/agents/agent_alex.png'}
                alt={agent.name}
                fill
                className="object-cover object-top"
                style={{ 
                  clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)',
                  filter: isActive ? 'none' : 'grayscale(50%)',
                  opacity: isActive ? 1 : 0.7
                }}
              />
            </div>
          </div>
          
          {/* Status badge */}
          <div 
            className="status-badge absolute -bottom-1 left-1/2 -translate-x-1/2"
            style={{
              background: isActive ? agent.color : 'var(--theme-card)',
              border: `1px solid ${isActive ? agent.color : 'var(--theme-border)'}`,
              color: isActive ? 'black' : 'var(--theme-text-dim)'
            }}
          >
            {isActive ? 'ACTIVE' : 'STANDBY'}
          </div>
        </div>
        
        <p 
          className="text-center text-xs font-display font-bold tracking-widest uppercase"
          style={{ color: isActive ? agent.color : 'var(--theme-text)', textShadow: isActive ? `0 0 10px ${agent.color}` : undefined }}
        >
          {agent.name}
        </p>
        <p className="text-center text-[10px] text-[var(--theme-text-dim)] font-mono">
          [{agent.role.toUpperCase()}]
        </p>
        
        {/* Power bar */}
        <div className="mt-2 h-1 bg-[var(--theme-bg)] relative overflow-hidden">
          <motion.div
            className="h-full"
            style={{ backgroundColor: agent.color, boxShadow: isActive ? `0 0 10px ${agent.color}` : undefined }}
            animate={{ width: isActive ? '100%' : '40%' }}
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
        className="theme-card p-3 cursor-pointer"
        style={{
          ['--agent-color' as string]: agent.color,
          boxShadow: isActive ? `0 4px 20px ${agent.color}30` : undefined
        }}
      >
        <div className="relative mx-auto mb-3">
          <div 
            className="rounded-full p-[3px]"
            style={{ background: isActive ? `linear-gradient(135deg, ${agent.color}, var(--theme-accent))` : 'var(--theme-border)' }}
          >
            <div className="w-16 h-16 rounded-full overflow-hidden bg-[var(--theme-bg)] relative">
              <Image
                src={agentImages[agent.id] || '/agents/agent_alex.png'}
                alt={agent.name}
                fill
                className="object-cover object-top"
              />
            </div>
          </div>
          
          {isActive && (
            <>
              <div className="speaking-ring" style={{ borderColor: agent.color }} />
              <div className="speaking-ring" style={{ borderColor: agent.color, animationDelay: '0.5s' }} />
            </>
          )}
          
          {/* Mic indicator */}
          <div 
            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center"
            style={{ background: isActive ? 'var(--theme-danger)' : 'var(--theme-card)', border: `1px solid ${isActive ? 'transparent' : 'var(--theme-border)'}` }}
          >
            {isActive ? <Mic className="w-3 h-3 text-white" /> : <MicOff className="w-3 h-3 text-[var(--theme-text-dim)]" />}
          </div>
        </div>
        
        <p className="text-center font-display text-sm font-semibold" style={{ color: isActive ? agent.color : 'var(--theme-text)' }}>
          {agent.name}
        </p>
        <p className="text-center text-[10px] text-[var(--theme-text-dim)] uppercase tracking-wider">
          {agent.role}
        </p>
        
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

  // Mission Control: hex corners with TX indicator
  return (
    <motion.div
      animate={{ scale: isActive ? 1.02 : 1 }}
      className="mc-panel p-3 cursor-pointer relative"
      style={{
        ['--agent-color' as string]: agent.color,
        borderColor: isActive ? agent.color : 'var(--theme-border)',
        boxShadow: isActive ? `0 0 20px ${agent.color}30` : undefined
      }}
    >
      <div className="hex-corner hex-corner-tl" style={{ borderColor: isActive ? agent.color : undefined }} />
      <div className="hex-corner hex-corner-br" style={{ borderColor: isActive ? agent.color : undefined }} />
      
      {isActive && <div className="tx-indicator">TX</div>}
      
      <div className="relative mx-auto mb-2">
        <div 
          className="w-14 h-14 rounded-full overflow-hidden border-2 mx-auto relative"
          style={{ 
            borderColor: isActive ? agent.color : 'var(--theme-border)',
            boxShadow: isActive ? `0 0 15px ${agent.color}40` : undefined
          }}
        >
          <Image
            src={agentImages[agent.id] || '/agents/agent_alex.png'}
            alt={agent.name}
            fill
            className="object-cover object-top"
          />
        </div>
        
        {isActive && <div className="avatar-ring" style={{ borderColor: agent.color }} />}
        
        {/* Status dot */}
        <div 
          className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[var(--theme-panel)] ${isActive ? 'status-pulse' : ''}`}
          style={{ backgroundColor: isActive ? agent.color : 'var(--theme-success)' }}
        />
      </div>
      
      <p 
        className="text-center text-xs font-display font-bold tracking-wider uppercase"
        style={{ color: isActive ? agent.color : 'var(--theme-text)' }}
      >
        {agent.name}
      </p>
      <p className="text-center text-[9px] text-[var(--theme-text-dim)] font-mono tracking-wide">
        {agent.role.toUpperCase()}
      </p>
      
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
    </motion.div>
  )
}

function StatusFooter({ theme }: { theme: string }) {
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
          <span className="text-[var(--theme-accent)]">5 UNITS</span>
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

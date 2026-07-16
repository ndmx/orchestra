'use client'

import { motion } from 'framer-motion'

const PHASES = [
  { id: 'arrival', label: 'ARRIVAL' },
  { id: 'exploration', label: 'EXPLORATION' },
  { id: 'heat', label: 'HEAT' },
  { id: 'landing', label: 'LANDING' },
] as const

interface RundownBarProps {
  currentPhase: string | null
  hidden?: boolean
}

export default function RundownBar({ currentPhase, hidden }: RundownBarProps) {
  if (hidden) return null

  const activeIndex = currentPhase
    ? PHASES.findIndex((p) => p.id === currentPhase)
    : -1

  return (
    <div className="stage-rundown relative w-full px-1">
      <div className="flex items-stretch gap-0.5 relative">
        {PHASES.map((phase, i) => {
          const isActive = activeIndex === i
          const isPast = activeIndex > i
          return (
            <div
              key={phase.id}
              className="relative flex-1 min-w-0 py-1.5 px-1 text-center border-y border-r first:border-l border-white/10"
              style={{
                background: isActive
                  ? 'linear-gradient(180deg, rgba(239,68,68,0.25) 0%, rgba(239,68,68,0.08) 100%)'
                  : isPast
                    ? 'rgba(255,255,255,0.04)'
                    : 'rgba(0,0,0,0.35)',
              }}
            >
              <span
                className="font-mono text-[9px] sm:text-[10px] tracking-[0.14em] uppercase block truncate"
                style={{
                  color: isActive ? '#fca5a5' : isPast ? '#94a3b8' : '#475569',
                  fontWeight: isActive ? 700 : 500,
                  textShadow: isActive ? '0 0 12px rgba(239,68,68,0.6)' : undefined,
                }}
              >
                {phase.label}
              </span>
              {isActive && (
                <motion.div
                  layoutId="stage-rundown-indicator"
                  className="absolute bottom-0 left-0 right-0 h-0.5"
                  style={{
                    background: 'linear-gradient(90deg, transparent, #ef4444, transparent)',
                    boxShadow: '0 0 8px #ef4444',
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
            </div>
          )
        })}
      </div>
      <div className="absolute -top-3 left-0 font-mono text-[8px] tracking-[0.2em] text-slate-500 uppercase">
        RUNDOWN
      </div>
    </div>
  )
}

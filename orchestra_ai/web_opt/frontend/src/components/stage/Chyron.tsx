'use client'

import { AnimatePresence, motion } from 'framer-motion'

interface ChyronProps {
  name: string | null
  role: string | null
  signal: string | null
  color: string
  visible: boolean
}

function formatSignal(signal: string | null | undefined): string | null {
  if (!signal || signal === 'none') return null
  return signal.replace(/_/g, ' ').toUpperCase()
}

export default function Chyron({ name, role, signal, color, visible }: ChyronProps) {
  const signalLabel = formatSignal(signal)

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[min(420px,70%)]">
      <AnimatePresence>
        {visible && name && (
          <motion.div
            key={`${name}-${role}`}
            initial={{ x: -80, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -60, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="stage-chyron overflow-hidden"
          >
            <div
              className="h-1 w-full"
              style={{
                background: `linear-gradient(90deg, ${color}, ${color}40)`,
                boxShadow: `0 0 12px ${color}80`,
              }}
            />
            <div
              className="flex items-stretch"
              style={{
                background: 'linear-gradient(90deg, rgba(0,0,0,0.92) 0%, rgba(10,12,18,0.88) 100%)',
                borderLeft: `3px solid ${color}`,
              }}
            >
              <div className="px-4 py-2.5 min-w-0">
                <div
                  className="font-mono text-lg sm:text-xl font-bold tracking-wide uppercase truncate leading-tight"
                  style={{ color: '#f8fafc', textShadow: `0 0 20px ${color}50` }}
                >
                  {name}
                </div>
                <div className="font-mono text-[10px] sm:text-[11px] tracking-[0.18em] uppercase text-slate-400 mt-0.5 truncate">
                  {role || 'PANELIST'}
                </div>
              </div>
              {signalLabel && (
                <div
                  className="flex items-center px-3 border-l border-white/10"
                  style={{ background: `${color}22` }}
                >
                  <span
                    className="font-mono text-[10px] font-bold tracking-[0.16em] whitespace-nowrap"
                    style={{ color }}
                  >
                    {signalLabel}
                  </span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

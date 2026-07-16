'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

interface OnAirLampProps {
  isProcessing: boolean
  /** ISO timestamp of first message; null resets timer */
  sessionStart: string | null
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function OnAirLamp({ isProcessing, sessionStart }: OnAirLampProps) {
  const [elapsed, setElapsed] = useState('00:00')

  useEffect(() => {
    if (!sessionStart) {
      setElapsed('00:00')
      return
    }
    const start = new Date(sessionStart).getTime()
    const tick = () => setElapsed(formatElapsed(Date.now() - start))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [sessionStart])

  return (
    <div className="stage-on-air flex items-center gap-3 select-none">
      <div
        className={`flex items-center gap-2 px-3 py-1.5 border ${
          isProcessing ? 'stage-on-air-live' : 'stage-on-air-standby'
        }`}
      >
        <motion.span
          className="w-2.5 h-2.5 rounded-full"
          style={{
            backgroundColor: isProcessing ? '#ef4444' : '#64748b',
            boxShadow: isProcessing ? '0 0 10px #ef4444, 0 0 20px #ef444480' : 'none',
          }}
          animate={isProcessing ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
          transition={isProcessing ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } : {}}
        />
        <span
          className="font-mono text-[11px] font-bold tracking-[0.2em] uppercase"
          style={{ color: isProcessing ? '#fca5a5' : '#94a3b8' }}
        >
          {isProcessing ? 'ON AIR' : 'STANDBY'}
        </span>
      </div>
      <div className="font-mono text-[11px] tabular-nums tracking-wider text-slate-400">
        <span className="text-slate-600 mr-1.5 text-[9px] tracking-[0.15em]">T+</span>
        {elapsed}
      </div>
    </div>
  )
}

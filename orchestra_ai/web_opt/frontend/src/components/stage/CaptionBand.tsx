'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

export interface CaptionSource {
  agentId: string
  agentName: string
  content: string
  color: string
}

interface CaptionBandProps {
  /** Streaming speakers — most recent chunk wins when multiple */
  sources: CaptionSource[]
  /** Prefer this agent when multiple are speaking (last content_chunk) */
  preferredAgentId?: string | null
}

const MAX_LINES = 3
const THROTTLE_MS = 80

function splitLines(text: string, maxChars = 78): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  // Prefer last ~2–3 visual lines of the stream
  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    const next = current ? `${current} ${w}` : w
    if (next.length > maxChars && current) {
      lines.push(current)
      current = w
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines.slice(-MAX_LINES)
}

export default function CaptionBand({ sources, preferredAgentId }: CaptionBandProps) {
  const active = useMemo(() => {
    if (sources.length === 0) return null
    if (preferredAgentId) {
      const pref = sources.find((s) => s.agentId === preferredAgentId && s.content.trim())
      if (pref) return pref
    }
    // Most recent non-empty (sources ordered oldest→newest by parent)
    for (let i = sources.length - 1; i >= 0; i--) {
      if (sources[i].content.trim()) return sources[i]
    }
    return sources[sources.length - 1] || null
  }, [sources, preferredAgentId])

  const [display, setDisplay] = useState<CaptionSource | null>(null)
  const lastFlush = useRef(0)
  const pending = useRef<CaptionSource | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!active) {
      setDisplay(null)
      pending.current = null
      return
    }
    pending.current = active
    const now = Date.now()
    const elapsed = now - lastFlush.current
    if (elapsed >= THROTTLE_MS) {
      lastFlush.current = now
      setDisplay(active)
    } else if (!timerRef.current) {
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        lastFlush.current = Date.now()
        if (pending.current) setDisplay(pending.current)
      }, THROTTLE_MS - elapsed)
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [active])

  const lines = display ? splitLines(display.content) : []

  return (
    <div className="stage-caption-band relative w-full min-h-[4.5rem] flex flex-col justify-end">
      <div
        className="px-4 py-2.5 border-y border-white/10"
        style={{
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.82) 100%)',
        }}
      >
        <AnimatePresence mode="popLayout">
          {display && lines.length > 0 ? (
            <motion.div
              key={display.agentId}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="space-y-0.5"
            >
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: display.color,
                    boxShadow: `0 0 6px ${display.color}`,
                  }}
                />
                <span
                  className="font-mono text-[9px] tracking-[0.18em] uppercase"
                  style={{ color: display.color }}
                >
                  {display.agentName}
                </span>
                <span className="font-mono text-[8px] text-slate-500 tracking-widest">
                  LIVE CAPTION
                </span>
              </div>
              {lines.map((line, i) => (
                <motion.p
                  key={`${i}-${line.slice(0, 24)}`}
                  initial={{ opacity: 0.4 }}
                  animate={{ opacity: i === lines.length - 1 ? 1 : 0.55 + i * 0.1 }}
                  className="font-mono text-[13px] sm:text-sm leading-snug text-slate-100"
                  style={{
                    textShadow: '0 1px 4px rgba(0,0,0,0.8)',
                  }}
                >
                  {line}
                  {i === lines.length - 1 && (
                    <span
                      className="inline-block w-0.5 h-3.5 ml-0.5 align-middle animate-pulse"
                      style={{ backgroundColor: display.color }}
                    />
                  )}
                </motion.p>
              ))}
            </motion.div>
          ) : (
            <motion.p
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.35 }}
              className="font-mono text-[11px] tracking-[0.2em] text-slate-500 uppercase text-center py-2"
            >
              Captions standby
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

'use client'

import { useMemo } from 'react'

interface TickerProps {
  /** Most recent Leo full_content snippets (newest last) */
  leoItems: string[]
  /** Fallback when no Leo content */
  fallback?: string
}

export default function Ticker({ leoItems, fallback = 'ORCHESTRA LIVE' }: TickerProps) {
  const crawlText = useMemo(() => {
    const cleaned = leoItems
      .map((t) => t.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(-4)

    if (cleaned.length === 0) {
      return `RESEARCH DESK // ${fallback}  ·  ORCHESTRA LIVE  ·  MULTI-AGENT BROADCAST`
    }

    return cleaned
      .map((t) => {
        const short = t.length > 220 ? `${t.slice(0, 220)}…` : t
        return `RESEARCH DESK // ${short}`
      })
      .join('   ···   ')
  }, [leoItems, fallback])

  const segment = `${crawlText}     ★★★     `

  return (
    <div className="stage-ticker relative w-full overflow-hidden border-t border-white/10">
      <div
        className="flex items-center h-7"
        style={{
          background: 'linear-gradient(90deg, #0a0a0c 0%, #12141a 40%, #0a0a0c 100%)',
        }}
      >
        <div
          className="flex-shrink-0 px-2.5 h-full flex items-center font-mono text-[9px] font-bold tracking-[0.16em] text-black z-10"
          style={{ background: '#f59e0b' }}
        >
          WIRE
        </div>
        <div className="stage-ticker-track flex-1 overflow-hidden relative">
          <div className="stage-ticker-crawl font-mono text-[11px] text-amber-100/90 tracking-wide whitespace-nowrap">
            <span>{segment}</span>
            <span aria-hidden="true">{segment}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

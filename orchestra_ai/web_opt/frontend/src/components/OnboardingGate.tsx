'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { KeyRound, Sparkles } from 'lucide-react'
import { useApiKeys } from '@/contexts/ApiKeysContext'

interface OnboardingGateProps {
  onOpenSettings: () => void
}

/**
 * First-run BYO-keys gate for the local Orchestra app.
 * Blocks the stage until at least one provider key (or OAuth) is available.
 */
export default function OnboardingGate({ onOpenSettings }: OnboardingGateProps) {
  const { hasRequiredKeys } = useApiKeys()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setVisible(!hasRequiredKeys())
  }, [hasRequiredKeys])

  if (!visible) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6"
    >
      <div className="theme-panel max-w-lg w-full p-8 shadow-2xl border border-[var(--theme-border)]">
        <div className="flex items-center gap-3 mb-4">
          <Sparkles className="w-6 h-6 text-[var(--theme-accent)]" />
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--theme-text-dim)]">
            Welcome to Orchestra
          </p>
        </div>
        <h2 className="text-2xl font-semibold text-[var(--theme-text)] mb-3">
          Bring your own keys
        </h2>
        <p className="text-[var(--theme-text-dim)] text-sm leading-relaxed mb-6">
          Orchestra runs on your computer and opens in your browser. It does not
          host frontier models for you. Add at least one API key — or connect a
          subscription login in Settings — and the cast can take the stage.
        </p>
        <ul className="text-sm text-[var(--theme-text-dim)] space-y-2 mb-8 list-disc pl-5">
          <li>Keys stay on this machine in your Orchestra app data folder.</li>
          <li>Use OpenAI, Anthropic, Google, xAI, or your own subscriptions.</li>
          <li>You can change providers anytime from Settings.</li>
        </ul>
        <button
          onClick={onOpenSettings}
          className="btn-primary inline-flex items-center gap-2 px-5 py-3 text-sm"
        >
          <KeyRound className="w-4 h-4" />
          Add keys &amp; continue
        </button>
      </div>
    </motion.div>
  )
}

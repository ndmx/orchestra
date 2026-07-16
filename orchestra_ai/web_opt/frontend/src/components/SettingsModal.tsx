'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Key, Upload, Download, Eye, EyeOff, Check, AlertCircle, FileText,
  Server, Trash2, Plus,
} from 'lucide-react'
import { useApiKeys } from '@/contexts/ApiKeysContext'
import { useTheme } from '@/contexts/ThemeContext'

export interface AgentInfo {
  id: string
  name: string
  role: string
  color: string
  available: boolean
  custom_provider: boolean
}

export interface ProviderOverrideInfo {
  agent_id: string
  base_url: string
  model_name: string
}

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
  /** Called after provider override save/remove so parent can re-fetch agents */
  onAgentsChanged?: () => void
}

export default function SettingsModal({ isOpen, onClose, onAgentsChanged }: SettingsModalProps) {
  const { apiKeys, updateApiKeys, clearApiKeys, loadFromEnv } = useApiKeys()
  const { theme } = useTheme()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [localKeys, setLocalKeys] = useState(apiKeys)
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({})
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState(false)

  // Custom provider form state
  const [personas, setPersonas] = useState<AgentInfo[]>([])
  const [overrides, setOverrides] = useState<ProviderOverrideInfo[]>([])
  const [providerAgentId, setProviderAgentId] = useState('')
  const [providerBaseUrl, setProviderBaseUrl] = useState('')
  const [providerModel, setProviderModel] = useState('')
  const [providerApiKey, setProviderApiKey] = useState('')
  const [showProviderKey, setShowProviderKey] = useState(false)
  const [providerSaving, setProviderSaving] = useState(false)
  const [providerError, setProviderError] = useState<string | null>(null)
  const [providerSuccess, setProviderSuccess] = useState<string | null>(null)

  const providers = [
    {
      id: 'openai' as const,
      name: 'OpenAI',
      placeholder: 'sk-...',
      description: 'For GPT models (Pat - Strategist)',
      color: '#10A37F',
    },
    {
      id: 'anthropic' as const,
      name: 'Anthropic',
      placeholder: 'sk-ant-...',
      description: 'For Claude models (Elena - Skeptic)',
      color: '#D4A373',
    },
    {
      id: 'google' as const,
      name: 'Google AI',
      placeholder: 'AIza...',
      description: 'For Gemini models (Leo - Analyst)',
      color: '#4285F4',
    },
    {
      id: 'xai' as const,
      name: 'xAI',
      placeholder: 'xai-...',
      description: 'For Grok models (Alex, Rico)',
      color: '#000000',
    },
    {
      id: 'heygen' as const,
      name: 'HeyGen',
      placeholder: 'hg-...',
      description: 'For video generation (optional)',
      color: '#FF6B6B',
    },
  ]

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/agents`)
      if (!res.ok) return
      const data: AgentInfo[] = await res.json()
      setPersonas(data)
      // Keep known override details; drop ones no longer custom; add stubs for new customs
      setOverrides((prev) => {
        const byId = Object.fromEntries(prev.map((o) => [o.agent_id, o]))
        return data
          .filter((a) => a.custom_provider)
          .map((a) => byId[a.id] || { agent_id: a.id, base_url: '', model_name: '' })
      })
      if (data.length > 0) {
        setProviderAgentId((curr) => curr || data[0].id)
      }
    } catch (error) {
      console.error('Failed to fetch agents for providers:', error)
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      setLocalKeys(apiKeys)
      fetchAgents()
      setProviderError(null)
      setProviderSuccess(null)
    }
  }, [isOpen, apiKeys, fetchAgents])

  const handleSave = () => {
    updateApiKeys(localKeys)
    setSaveSuccess(true)
    setTimeout(() => {
      setSaveSuccess(false)
      onClose()
    }, 1500)
  }

  const handleClear = () => {
    if (confirm('Clear all API keys? This cannot be undone.')) {
      clearApiKeys()
      setLocalKeys({
        openai: '',
        anthropic: '',
        google: '',
        xai: '',
        heygen: '',
      })
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      loadFromEnv(text)
      setLocalKeys(prev => {
        // Reload from context after a brief delay
        setTimeout(() => {
          const stored = localStorage.getItem('orchestra_api_keys')
          if (stored) {
            setLocalKeys(JSON.parse(stored))
          }
        }, 100)
        return prev
      })
      setUploadSuccess(true)
      setTimeout(() => setUploadSuccess(false), 3000)
    } catch (error) {
      console.error('Failed to read .env file:', error)
      alert('Failed to read .env file')
    }

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleDownloadEnv = () => {
    const envContent = Object.entries(localKeys)
      .filter(([_, value]) => value)
      .map(([key, value]) => {
        const envKey = {
          openai: 'OPENAI_API_KEY',
          anthropic: 'ANTHROPIC_API_KEY',
          google: 'GOOGLE_API_KEY',
          xai: 'XAI_API_KEY',
          heygen: 'HEYGEN_API_KEY',
        }[key]
        return `${envKey}=${value}`
      })
      .join('\n')

    const blob = new Blob([envContent], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = '.env'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleSaveProvider = async () => {
    if (!providerAgentId || !providerBaseUrl.trim() || !providerModel.trim()) {
      setProviderError('Persona, base URL, and model are required')
      return
    }
    setProviderSaving(true)
    setProviderError(null)
    setProviderSuccess(null)
    try {
      const body: Record<string, string> = {
        agent_id: providerAgentId,
        base_url: providerBaseUrl.trim(),
        model_name: providerModel.trim(),
      }
      if (providerApiKey.trim()) {
        body.api_key = providerApiKey.trim()
      }
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/providers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const err = await res.text()
        throw new Error(err || `HTTP ${res.status}`)
      }
      setOverrides((prev) => {
        const rest = prev.filter((o) => o.agent_id !== providerAgentId)
        return [
          ...rest,
          {
            agent_id: providerAgentId,
            base_url: providerBaseUrl.trim(),
            model_name: providerModel.trim(),
          },
        ]
      })
      setProviderApiKey('')
      setProviderSuccess('Provider override saved')
      setTimeout(() => setProviderSuccess(null), 2500)
      await fetchAgents()
      onAgentsChanged?.()
    } catch (error) {
      console.error('Failed to save provider override:', error)
      setProviderError(error instanceof Error ? error.message : 'Failed to save override')
    } finally {
      setProviderSaving(false)
    }
  }

  const handleRemoveProvider = async (agentId: string) => {
    setProviderError(null)
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/providers/${agentId}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      setOverrides((prev) => prev.filter((o) => o.agent_id !== agentId))
      await fetchAgents()
      onAgentsChanged?.()
    } catch (error) {
      console.error('Failed to remove provider override:', error)
      setProviderError(error instanceof Error ? error.message : 'Failed to remove override')
    }
  }

  const personaName = (id: string) =>
    personas.find((p) => p.id === id)?.name ||
    id.charAt(0).toUpperCase() + id.slice(1)

  const hasAnyKeys = Object.values(localKeys).some(v => v)

  if (!isOpen) return null

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />

        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className={`relative w-full max-w-2xl max-h-[90vh] overflow-y-auto theme-panel ${
            theme === 'mission-control' ? 'mc-panel' : ''
          }`}
          style={{
            boxShadow: theme === 'cyberpunk' ? '0 0 40px var(--theme-accent)' : undefined,
          }}
        >
          {theme === 'mission-control' && (
            <>
              <div className="hex-corner hex-corner-tl" />
              <div className="hex-corner hex-corner-tr" />
              <div className="hex-corner hex-corner-bl" />
              <div className="hex-corner hex-corner-br" />
            </>
          )}
          {theme === 'cyberpunk' && <div className="corner-accent" />}

          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-[var(--theme-border)]">
            <div className="flex items-center gap-3">
              <Key className="w-6 h-6 text-[var(--theme-accent)]" />
              <div>
                <h2
                  className={`font-display text-xl font-bold ${
                    theme === 'cyberpunk' ? 'neon-text-cyan' : ''
                  }`}
                  style={{
                    color: 'var(--theme-accent)',
                    textTransform:
                      theme === 'mission-control' || theme === 'cyberpunk'
                        ? 'uppercase'
                        : 'none',
                    letterSpacing:
                      theme === 'mission-control' || theme === 'cyberpunk' ? '0.1em' : '-0.02em',
                  }}
                >
                  {theme === 'cyberpunk' ? 'SYSTEM_CONFIG' : 'API Settings'}
                </h2>
                <p className="text-xs text-[var(--theme-text-dim)] font-mono mt-1">
                  Configure AI provider credentials
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="btn-secondary p-2 hover:bg-[var(--theme-border)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Success/Upload notifications */}
          <AnimatePresence>
            {saveSuccess && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mx-6 mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-sm text-green-500">Settings saved successfully!</span>
              </motion.div>
            )}
            {uploadSuccess && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mx-6 mt-4 p-3 bg-blue-500/10 border border-blue-500/30 rounded flex items-center gap-2"
              >
                <Check className="w-4 h-4 text-blue-500" />
                <span className="text-sm text-blue-500">.env file loaded successfully!</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Body */}
          <div className="p-6 space-y-6">
            {/* Info box */}
            <div className="theme-card p-4 border-l-4" style={{ borderLeftColor: 'var(--theme-accent)' }}>
              <div className="flex gap-3">
                <AlertCircle className="w-5 h-5 text-[var(--theme-accent)] flex-shrink-0 mt-0.5" />
                <div className="text-sm text-[var(--theme-text-dim)]">
                  <p className="mb-2">
                    API keys are stored locally in your browser and never sent to our servers.
                  </p>
                  <p>
                    You need at least one AI provider key. Each agent uses a specific provider.
                  </p>
                </div>
              </div>
            </div>

            {/* Upload/Download buttons */}
            <div className="flex gap-3">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary flex-1 flex items-center justify-center gap-2 py-3"
              >
                <Upload className="w-4 h-4" />
                <span>Upload .env file</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".env"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                onClick={handleDownloadEnv}
                disabled={!hasAnyKeys}
                className="btn-secondary flex-1 flex items-center justify-center gap-2 py-3 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-4 h-4" />
                <span>Download .env</span>
              </button>
            </div>

            {/* API Key inputs */}
            <div className="space-y-4">
              {providers.map(provider => (
                <div key={provider.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: provider.color }}
                      />
                      <label className="text-sm font-medium text-[var(--theme-text)]">
                        {provider.name}
                      </label>
                    </div>
                    <span className="text-xs text-[var(--theme-text-dim)]">
                      {provider.description}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type={showKeys[provider.id] ? 'text' : 'password'}
                      value={localKeys[provider.id]}
                      onChange={e =>
                        setLocalKeys(prev => ({ ...prev, [provider.id]: e.target.value }))
                      }
                      placeholder={provider.placeholder}
                      className="theme-input w-full pr-10 font-mono text-sm"
                    />
                    <button
                      onClick={() =>
                        setShowKeys(prev => ({ ...prev, [provider.id]: !prev[provider.id] }))
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-dim)] hover:text-[var(--theme-text)]"
                    >
                      {showKeys[provider.id] ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Custom providers */}
            <div className="space-y-4 pt-2 border-t border-[var(--theme-border)]">
              <div className="flex items-start gap-2">
                <Server className="w-4 h-4 text-[var(--theme-accent)] mt-0.5 flex-shrink-0" />
                <div>
                  <h3
                    className="text-sm font-semibold text-[var(--theme-text)]"
                    style={{
                      textTransform:
                        theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
                      letterSpacing:
                        theme === 'mission-control' || theme === 'cyberpunk' ? '0.08em' : 'normal',
                    }}
                  >
                    Custom providers
                  </h3>
                  <p className="text-[11px] text-[var(--theme-text-dim)] mt-1 leading-relaxed">
                    Any OpenAI-compatible endpoint: OpenRouter, Ollama (
                    <span className="font-mono">http://localhost:11434/v1</span>
                    ), LM Studio…
                  </p>
                </div>
              </div>

              <div className="theme-card p-4 space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--theme-text-dim)]">Persona</label>
                  <select
                    value={providerAgentId}
                    onChange={(e) => setProviderAgentId(e.target.value)}
                    className="theme-input w-full text-sm"
                  >
                    {personas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.role}
                        {p.custom_provider ? ' (override active)' : ''}
                        {!p.available ? ' (no key)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--theme-text-dim)]">Base URL</label>
                  <input
                    type="text"
                    value={providerBaseUrl}
                    onChange={(e) => setProviderBaseUrl(e.target.value)}
                    placeholder="https://openrouter.ai/api/v1"
                    className="theme-input w-full font-mono text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--theme-text-dim)]">Model</label>
                  <input
                    type="text"
                    value={providerModel}
                    onChange={(e) => setProviderModel(e.target.value)}
                    placeholder="llama3.2"
                    className="theme-input w-full font-mono text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--theme-text-dim)]">
                    API key <span className="opacity-60">(optional)</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showProviderKey ? 'text' : 'password'}
                      value={providerApiKey}
                      onChange={(e) => setProviderApiKey(e.target.value)}
                      placeholder="Optional — leave blank if endpoint needs none"
                      className="theme-input w-full pr-10 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowProviderKey((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-dim)] hover:text-[var(--theme-text)]"
                    >
                      {showProviderKey ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSaveProvider}
                  disabled={providerSaving}
                  className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  {providerSaving ? 'Saving…' : 'Save override'}
                </button>
                {providerError && (
                  <p className="text-xs text-red-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    {providerError}
                  </p>
                )}
                {providerSuccess && (
                  <p className="text-xs text-green-500 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 flex-shrink-0" />
                    {providerSuccess}
                  </p>
                )}
              </div>

              {overrides.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
                    Active overrides
                  </p>
                  <ul className="space-y-2">
                    {overrides.map((o) => (
                      <li
                        key={o.agent_id}
                        className="theme-card px-3 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--theme-text)] truncate">
                            {personaName(o.agent_id)}
                          </p>
                          <p className="text-[11px] font-mono text-[var(--theme-text-dim)] truncate">
                            {o.base_url || 'custom endpoint'}
                            {o.model_name ? ` · ${o.model_name}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveProvider(o.agent_id)}
                          className="btn-secondary p-2 text-red-400 hover:bg-red-500/10 flex-shrink-0"
                          title={`Remove override for ${personaName(o.agent_id)}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Instructions */}
            <div className="theme-card p-4">
              <div className="flex items-start gap-2 mb-3">
                <FileText className="w-4 h-4 text-[var(--theme-accent)] mt-0.5" />
                <h3 className="text-sm font-semibold text-[var(--theme-text)]">
                  Getting API Keys
                </h3>
              </div>
              <ul className="text-xs text-[var(--theme-text-dim)] space-y-2 ml-6">
                <li>
                  <strong>OpenAI:</strong>{' '}
                  <a
                    href="https://platform.openai.com/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--theme-accent)] hover:underline"
                  >
                    platform.openai.com/api-keys
                  </a>
                </li>
                <li>
                  <strong>Anthropic:</strong>{' '}
                  <a
                    href="https://console.anthropic.com/settings/keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--theme-accent)] hover:underline"
                  >
                    console.anthropic.com/settings/keys
                  </a>
                </li>
                <li>
                  <strong>Google AI:</strong>{' '}
                  <a
                    href="https://makersuite.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--theme-accent)] hover:underline"
                  >
                    makersuite.google.com/app/apikey
                  </a>
                </li>
                <li>
                  <strong>xAI:</strong>{' '}
                  <a
                    href="https://console.x.ai"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--theme-accent)] hover:underline"
                  >
                    console.x.ai
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between p-6 border-t border-[var(--theme-border)]">
            <button
              onClick={handleClear}
              disabled={!hasAnyKeys}
              className="btn-secondary px-4 py-2 text-red-500 hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Clear All
            </button>
            <div className="flex gap-3">
              <button onClick={onClose} className="btn-secondary px-6 py-2">
                Cancel
              </button>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleSave}
                className="btn-primary px-6 py-2 flex items-center gap-2"
              >
                {saveSuccess ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <>
                    <Key className="w-4 h-4" />
                    <span>Save Settings</span>
                  </>
                )}
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}

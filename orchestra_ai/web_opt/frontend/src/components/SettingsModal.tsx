'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Key, Upload, Download, Eye, EyeOff, Check, AlertCircle, FileText,
  Server, Trash2, Plus, Users, RotateCcw, Loader2, Wand2, Save,
} from 'lucide-react'
import { useApiKeys } from '@/contexts/ApiKeysContext'
import { useTheme } from '@/contexts/ThemeContext'
import { resolveAgentAvatar, isRemoteAvatar } from '@/lib/agentAvatar'

export interface AgentInfo {
  id: string
  name: string
  role: string
  color: string
  available: boolean
  custom_provider: boolean
  /** Relative URL on the API host when set; null uses built-in avatar */
  avatar_url?: string | null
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

  // Cast / persona customization
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({})
  const [avatarPrompts, setAvatarPrompts] = useState<Record<string, string>>({})
  const [personaBusy, setPersonaBusy] = useState<Record<string, string | null>>({})
  const [personaErrors, setPersonaErrors] = useState<Record<string, string | null>>({})
  const [personaSuccess, setPersonaSuccess] = useState<Record<string, string | null>>({})
  const avatarFileRefs = useRef<Record<string, HTMLInputElement | null>>({})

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
      setNameDrafts(Object.fromEntries(data.map((a) => [a.id, a.name])))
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
      setPersonaErrors({})
      setPersonaSuccess({})
      setAvatarPrompts({})
      setPersonaBusy({})
    }
  }, [isOpen, apiKeys, fetchAgents])

  const setBusy = (agentId: string, action: string | null) => {
    setPersonaBusy((prev) => ({ ...prev, [agentId]: action }))
  }

  const setErr = (agentId: string, msg: string | null) => {
    setPersonaErrors((prev) => ({ ...prev, [agentId]: msg }))
  }

  const setOk = (agentId: string, msg: string | null) => {
    setPersonaSuccess((prev) => ({ ...prev, [agentId]: msg }))
    if (msg) {
      setTimeout(() => {
        setPersonaSuccess((prev) => (prev[agentId] === msg ? { ...prev, [agentId]: null } : prev))
      }, 2500)
    }
  }

  const parseErrorDetail = async (res: Response): Promise<string> => {
    try {
      const body = await res.json()
      if (typeof body?.detail === 'string') return body.detail
      if (Array.isArray(body?.detail)) {
        return body.detail.map((d: { msg?: string }) => d.msg || JSON.stringify(d)).join('; ')
      }
      if (body?.message) return String(body.message)
      return JSON.stringify(body)
    } catch {
      return (await res.text().catch(() => '')) || `HTTP ${res.status}`
    }
  }

  const afterPersonaChange = async (agentId: string, successMsg: string) => {
    setOk(agentId, successMsg)
    await fetchAgents()
    onAgentsChanged?.()
  }

  const handleRenamePersona = async (agentId: string) => {
    const draft = (nameDrafts[agentId] ?? '').trim()
    // Empty save resets to default; non-empty: 1–24 alphanumeric (+ spaces)
    if (draft) {
      const compact = draft.replace(/ /g, '')
      if (compact.length > 24 || !/^[a-zA-Z0-9]+$/.test(compact) || draft.length > 24) {
        setErr(agentId, 'Names: 1-24 alphanumeric characters')
        return
      }
    }
    setBusy(agentId, 'rename')
    setErr(agentId, null)
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/personas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent_id: agentId, display_name: draft }),
      })
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      await afterPersonaChange(agentId, draft ? 'Name saved' : 'Name reset to default')
    } catch (error) {
      console.error('Failed to rename persona:', error)
      setErr(agentId, error instanceof Error ? error.message : 'Failed to rename')
    } finally {
      setBusy(agentId, null)
    }
  }

  const handleUploadAvatar = async (agentId: string, file: File) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp']
    if (!allowed.includes(file.type)) {
      setErr(agentId, 'PNG, JPEG, or WebP only')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setErr(agentId, 'Max 5MB')
      return
    }
    setBusy(agentId, 'upload')
    setErr(agentId, null)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/personas/${agentId}/avatar`,
        { method: 'POST', body: form },
      )
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      await afterPersonaChange(agentId, 'Avatar uploaded')
    } catch (error) {
      console.error('Failed to upload avatar:', error)
      setErr(agentId, error instanceof Error ? error.message : 'Upload failed')
    } finally {
      setBusy(agentId, null)
      const input = avatarFileRefs.current[agentId]
      if (input) input.value = ''
    }
  }

  const handleGenerateAvatar = async (agentId: string) => {
    const prompt = (avatarPrompts[agentId] || '').trim()
    if (!prompt) {
      setErr(agentId, 'Enter a prompt to generate an avatar')
      return
    }
    setBusy(agentId, 'generate')
    setErr(agentId, null)
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/personas/${agentId}/avatar/generate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt }),
        },
      )
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      await afterPersonaChange(agentId, 'Avatar generated')
    } catch (error) {
      console.error('Failed to generate avatar:', error)
      setErr(agentId, error instanceof Error ? error.message : 'Generation failed')
    } finally {
      setBusy(agentId, null)
    }
  }

  const handleResetPersona = async (agentId: string) => {
    if (!confirm(`Reset ${nameDrafts[agentId] || agentId} to default name and avatar?`)) return
    setBusy(agentId, 'reset')
    setErr(agentId, null)
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/personas/${agentId}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      setAvatarPrompts((prev) => ({ ...prev, [agentId]: '' }))
      await afterPersonaChange(agentId, 'Reset to defaults')
    } catch (error) {
      console.error('Failed to reset persona:', error)
      setErr(agentId, error instanceof Error ? error.message : 'Reset failed')
    } finally {
      setBusy(agentId, null)
    }
  }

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

            {/* Cast — persona names & avatars */}
            <div className="space-y-4 pt-2 border-t border-[var(--theme-border)]">
              <div className="flex items-start gap-2">
                <Users className="w-4 h-4 text-[var(--theme-accent)] mt-0.5 flex-shrink-0" />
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
                    Cast
                  </h3>
                  <p className="text-[11px] text-[var(--theme-text-dim)] mt-1 leading-relaxed">
                    Rename personas and change avatars. Empty name + save restores the default.
                    Generation needs an xAI key and may take 10–20s.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {personas.map((persona) => {
                  const busy = personaBusy[persona.id]
                  const isBusy = !!busy
                  const avatarSrc = resolveAgentAvatar(persona.id, persona.avatar_url)
                  const remote = isRemoteAvatar(avatarSrc)
                  return (
                    <div key={persona.id} className="theme-card p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        {/* Avatar preview */}
                        <div
                          className="w-14 h-14 rounded-full overflow-hidden border-2 flex-shrink-0 relative bg-[var(--theme-bg)]"
                          style={{ borderColor: persona.color || 'var(--theme-border)' }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={avatarSrc}
                            alt={persona.name}
                            className="w-full h-full object-cover object-top"
                            key={avatarSrc}
                          />
                          {busy === 'generate' && (
                            <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                              <Loader2 className="w-5 h-5 text-white animate-spin" />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full flex-shrink-0"
                              style={{ backgroundColor: persona.color }}
                            />
                            <span className="text-xs text-[var(--theme-text-dim)] font-mono uppercase tracking-wider">
                              {persona.role}
                            </span>
                            {remote && (
                              <span className="text-[8px] font-mono text-[var(--theme-accent)] uppercase">
                                custom
                              </span>
                            )}
                          </div>

                          {/* Rename */}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={nameDrafts[persona.id] ?? persona.name}
                              onChange={(e) =>
                                setNameDrafts((prev) => ({
                                  ...prev,
                                  [persona.id]: e.target.value,
                                }))
                              }
                              maxLength={24}
                              placeholder="Display name"
                              disabled={isBusy}
                              className="theme-input flex-1 text-sm min-w-0"
                            />
                            <button
                              type="button"
                              onClick={() => handleRenamePersona(persona.id)}
                              disabled={isBusy}
                              className="btn-secondary px-3 py-2 text-xs flex items-center gap-1.5 disabled:opacity-50 flex-shrink-0"
                              title="Save name (empty resets to default)"
                            >
                              {busy === 'rename' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                              Save
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Avatar actions */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Upload */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
                            Upload
                          </label>
                          <input
                            ref={(el) => {
                              avatarFileRefs.current[persona.id] = el
                            }}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (file) handleUploadAvatar(persona.id, file)
                            }}
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => avatarFileRefs.current[persona.id]?.click()}
                            className="btn-secondary w-full py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            {busy === 'upload' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            {busy === 'upload' ? 'Uploading…' : 'Upload image'}
                          </button>
                          <p className="text-[10px] text-[var(--theme-text-dim)]">
                            PNG / JPEG / WebP · max 5MB
                          </p>
                        </div>

                        {/* Generate */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
                            Generate
                          </label>
                          <textarea
                            value={avatarPrompts[persona.id] || ''}
                            onChange={(e) =>
                              setAvatarPrompts((prev) => ({
                                ...prev,
                                [persona.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g. sharp-eyed skeptic with short dark hair"
                            rows={2}
                            disabled={isBusy}
                            className="theme-input w-full text-xs resize-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy || !(avatarPrompts[persona.id] || '').trim()}
                            onClick={() => handleGenerateAvatar(persona.id)}
                            className="btn-secondary w-full py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            {busy === 'generate' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Wand2 className="w-3.5 h-3.5" />
                            )}
                            {busy === 'generate' ? 'Generating…' : 'Generate'}
                          </button>
                        </div>
                      </div>

                      {/* Reset + status */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResetPersona(persona.id)}
                          className="btn-secondary px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-1.5 disabled:opacity-50"
                          title="Reset name and avatar to defaults"
                        >
                          {busy === 'reset' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          Reset
                        </button>
                        <div className="min-w-0 flex-1 text-right">
                          {personaErrors[persona.id] && (
                            <p className="text-xs text-red-400 flex items-center justify-end gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="truncate">{personaErrors[persona.id]}</span>
                            </p>
                          )}
                          {personaSuccess[persona.id] && !personaErrors[persona.id] && (
                            <p className="text-xs text-green-500 flex items-center justify-end gap-1.5">
                              <Check className="w-3.5 h-3.5 flex-shrink-0" />
                              {personaSuccess[persona.id]}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
                {personas.length === 0 && (
                  <p className="text-xs text-[var(--theme-text-dim)] text-center py-4">
                    Loading personas…
                  </p>
                )}
              </div>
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

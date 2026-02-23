'use client'

import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Key, Upload, Download, Eye, EyeOff, Check, AlertCircle, FileText } from 'lucide-react'
import { useApiKeys } from '@/contexts/ApiKeysContext'
import { useTheme } from '@/contexts/ThemeContext'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

export default function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { apiKeys, updateApiKeys, clearApiKeys, loadFromEnv } = useApiKeys()
  const { theme } = useTheme()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [localKeys, setLocalKeys] = useState(apiKeys)
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({})
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState(false)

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

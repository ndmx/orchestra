'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Key, Upload, Download, Eye, EyeOff, Check, AlertCircle, FileText,
  Server, Trash2, Plus, Users, RotateCcw, Loader2, Wand2, Save,
  LogIn, LogOut, Copy, ExternalLink, Shield, Sparkles, RefreshCw,
} from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { resolveAgentAvatar, isRemoteAvatar } from '@/lib/agentAvatar'
import { apiUrl } from '@/lib/api'
import LocalModelSettings from '@/components/LocalModelSettings'
import ControlPanel from '@/components/ControlPanel'

/** Subscription OAuth providers supported by the backend */
export type OAuthProvider = 'xai' | 'openai'

export interface AgentInfo {
  id: string
  name: string
  role: string
  color: string
  available: boolean
  custom_provider: boolean
  /** Relative URL on the API host when set; null uses built-in avatar */
  avatar_url?: string | null
  /** Which subscription backs this persona, if any */
  oauth_provider?: string | null
}

export type PersonaMode = 'default' | 'user' | 'self_tune'

export interface PersonaTuningState {
  mode: PersonaMode
  /** The active trait/stance text injected into this persona's voice */
  overlay: string
  /** A self-tune adjustment the persona proposed, awaiting approval */
  proposed?: string | null
}

interface AuthAccount {
  provider: string
  expires_at?: string
  scope?: string
  has_refresh?: boolean
}

interface AuthStatus {
  xai: AuthAccount | null
  openai: AuthAccount | null
}

interface DeviceCodeStart {
  provider: string
  user_code: string
  verification_uri: string
  interval: number
  expires_in: number
}

interface DeviceCodePoll {
  status: 'pending' | 'complete' | 'denied' | 'expired'
  interval?: number
  account?: AuthAccount
}

/** In-progress device-code login for one provider */
interface LoginFlow {
  provider: OAuthProvider
  userCode: string
  verificationUri: string
  interval: number
  expiresAt: number
  error: string | null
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

const keyFields = {
  OPENAI_API_KEY: 'openai',
  ANTHROPIC_API_KEY: 'anthropic',
  GOOGLE_API_KEY: 'google',
  XAI_API_KEY: 'xai',
} as const

const emptyKeys = { openai: '', anthropic: '', google: '', xai: '' }

export default function SettingsModal({ isOpen, onClose, onAgentsChanged }: SettingsModalProps) {
  const { theme } = useTheme()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [localKeys, setLocalKeys] = useState(emptyKeys)
  const [storedKeys, setStoredKeys] = useState(false)
  const [keysBusy, setKeysBusy] = useState(false)
  const [keyError, setKeyError] = useState<string | null>(null)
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

  const [updatesAutomatic, setUpdatesAutomatic] = useState(false)
  const [appVersion, setAppVersion] = useState<string | null>(null)
  const [updatesBusy, setUpdatesBusy] = useState(false)
  const [updatesMessage, setUpdatesMessage] = useState<string | null>(null)
  const [updatesError, setUpdatesError] = useState<string | null>(null)
  const [updateReleaseUrl, setUpdateReleaseUrl] = useState<string | null>(null)

  // Cast / persona customization
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({})
  const [avatarPrompts, setAvatarPrompts] = useState<Record<string, string>>({})
  const [personaBusy, setPersonaBusy] = useState<Record<string, string | null>>({})
  const [personaErrors, setPersonaErrors] = useState<Record<string, string | null>>({})
  const [personaSuccess, setPersonaSuccess] = useState<Record<string, string | null>>({})
  const avatarFileRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Persona self-tuning: how each persona's traits evolve
  const [tuning, setTuning] = useState<Record<string, PersonaTuningState>>({})
  const [overlayDrafts, setOverlayDrafts] = useState<Record<string, string>>({})

  // Subscription OAuth sign-in
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null)
  const [authStatusLoading, setAuthStatusLoading] = useState(false)
  const [authBusy, setAuthBusy] = useState<Partial<Record<OAuthProvider, string | null>>>({})
  const [authError, setAuthError] = useState<Partial<Record<OAuthProvider, string | null>>>({})
  const [loginFlow, setLoginFlow] = useState<LoginFlow | null>(null)
  const [loginRemainingSec, setLoginRemainingSec] = useState(0)
  const [codeCopied, setCodeCopied] = useState(false)
  const loginPollRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loginActiveRef = useRef(false)

  const oauthProviders: {
    id: OAuthProvider
    name: string
    note: string
    caution?: boolean
    color: string
  }[] = [
    {
      id: 'xai',
      name: 'xAI (SuperGrok / X Premium+)',
      note:
        "Uses your SuperGrok / X Premium+ subscription. Standard SuperGrok tiers may be denied API access (you'd see a 'tier' error) — an API key still works.",
      color: '#000000',
    },
    {
      id: 'openai',
      name: 'OpenAI (ChatGPT Plus/Pro)',
      note:
        "⚠ Uses the Codex backend via your ChatGPT plan. This reuses the public Codex client and may violate OpenAI's Terms of Service; it can stop working without notice. API keys are the supported path.",
      caution: true,
      color: '#10A37F',
    },
  ]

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
  ]

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl()}/agents`)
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

  const fetchTuning = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl()}/personas/tuning`)
      if (!res.ok) return
      const data = await res.json()
      const t: Record<string, PersonaTuningState> = data?.tuning || {}
      setTuning(t)
      setOverlayDrafts((prev) => {
        const next = { ...prev }
        for (const [id, v] of Object.entries(t)) {
          if (next[id] === undefined) next[id] = v.overlay || ''
        }
        return next
      })
    } catch (error) {
      console.error('Failed to fetch persona tuning:', error)
    }
  }, [])

  const fetchAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true)
    try {
      const res = await fetch(`${apiUrl()}/auth/status`)
      if (!res.ok) return
      const data: AuthStatus = await res.json()
      setAuthStatus({
        xai: data.xai ?? null,
        openai: data.openai ?? null,
      })
    } catch (error) {
      console.error('Failed to fetch auth status:', error)
    } finally {
      setAuthStatusLoading(false)
    }
  }, [])

  const clearLoginPoll = useCallback(() => {
    if (loginPollRef.current) {
      clearTimeout(loginPollRef.current)
      loginPollRef.current = null
    }
  }, [])

  const cancelLoginFlow = useCallback(() => {
    loginActiveRef.current = false
    clearLoginPoll()
    setLoginFlow(null)
    setLoginRemainingSec(0)
    setCodeCopied(false)
  }, [clearLoginPoll])

  const fetchUpdatesPrefs = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl()}/settings`)
      if (!res.ok) return
      const data = await res.json()
      if (data.app_version) setAppVersion(String(data.app_version))
      if (data.updates) setUpdatesAutomatic(Boolean(data.updates.automatic))
    } catch {
      /* ignore */
    }
  }, [])

  const handleCheckUpdates = useCallback(async () => {
    setUpdatesBusy(true)
    setUpdatesError(null)
    setUpdatesMessage(null)
    setUpdateReleaseUrl(null)
    try {
      const res = await fetch(`${apiUrl()}/updates/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ automatic: updatesAutomatic }),
      })
      const data = await res.json()
      if (!data.ok) {
        setUpdatesError(data.error || 'Update check failed')
        return
      }
      if (data.update_available) {
        setUpdatesMessage(`Update available: ${data.latest_tag} (you have v${data.current_version})`)
        setUpdateReleaseUrl(data.release_url || null)
      } else {
        setUpdatesMessage(`You're up to date (v${data.current_version})`)
      }
    } catch (e) {
      setUpdatesError(e instanceof Error ? e.message : 'Update check failed')
    } finally {
      setUpdatesBusy(false)
    }
  }, [updatesAutomatic])

  const handleToggleAutomaticUpdates = useCallback(
    async (next: boolean) => {
      setUpdatesAutomatic(next)
      try {
        await fetch(`${apiUrl()}/settings`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates_automatic: next }),
        })
      } catch {
        /* ignore */
      }
    },
    [],
  )

  useEffect(() => {
    if (isOpen) {
      setLocalKeys(emptyKeys)
      setKeyError(null)
      setSaveSuccess(false)
      setUploadSuccess(false)
      fetch(`${apiUrl()}/api-keys/status`)
        .then(async response => {
          if (!response.ok) throw new Error('Could not read API key status.')
          const status = await response.json()
          setStoredKeys(Object.values(status).some(value => value === true))
        })
        .catch(() => setKeyError('Could not read API key status.'))
      fetchAgents()
      fetchAuthStatus()
      fetchTuning()
      fetchUpdatesPrefs()
      setProviderError(null)
      setProviderSuccess(null)
      setPersonaErrors({})
      setPersonaSuccess({})
      setAvatarPrompts({})
      setPersonaBusy({})
      setAuthError({})
      setAuthBusy({})
      setUpdatesMessage(null)
      setUpdatesError(null)
      setUpdateReleaseUrl(null)
    } else {
      cancelLoginFlow()
    }
  }, [isOpen, fetchAgents, fetchAuthStatus, fetchTuning, fetchUpdatesPrefs, cancelLoginFlow])

  // Countdown for device-code expiry
  useEffect(() => {
    if (!loginFlow || loginFlow.error) return
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((loginFlow.expiresAt - Date.now()) / 1000))
      setLoginRemainingSec(remaining)
      if (remaining <= 0 && loginActiveRef.current) {
        loginActiveRef.current = false
        clearLoginPoll()
        setLoginFlow((prev) =>
          prev ? { ...prev, error: 'Code expired. Please try again.' } : null,
        )
      }
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [loginFlow, clearLoginPoll])

  // Cleanup poll timer on unmount
  useEffect(() => {
    return () => {
      loginActiveRef.current = false
      clearLoginPoll()
    }
  }, [clearLoginPoll])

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

  const schedulePoll = useCallback(
    (provider: OAuthProvider, intervalSec: number) => {
      clearLoginPoll()
      const delay = Math.max(1, intervalSec) * 1000
      loginPollRef.current = setTimeout(async () => {
        if (!loginActiveRef.current) return
        try {
          const res = await fetch(
            `${apiUrl()}/auth/${provider}/poll`,
            { method: 'POST' },
          )
          if (!loginActiveRef.current) return

          if (res.status === 409) {
            loginActiveRef.current = false
            setLoginFlow((prev) =>
              prev ? { ...prev, error: 'No login in progress. Please try again.' } : null,
            )
            return
          }

          if (!res.ok) {
            const detail = await parseErrorDetail(res)
            if (!loginActiveRef.current) return
            // Keep polling on transient errors unless it's clearly fatal
            if (res.status >= 500) {
              schedulePoll(provider, intervalSec)
              return
            }
            loginActiveRef.current = false
            setLoginFlow((prev) =>
              prev ? { ...prev, error: detail || `Poll failed (HTTP ${res.status})` } : null,
            )
            return
          }

          const data: DeviceCodePoll = await res.json()
          if (!loginActiveRef.current) return

          if (data.status === 'pending') {
            const nextInterval = data.interval ?? intervalSec
            setLoginFlow((prev) => {
              if (!prev) return null
              if (prev.interval === nextInterval) return prev
              return { ...prev, interval: nextInterval }
            })
            schedulePoll(provider, nextInterval)
            return
          }

          if (data.status === 'complete') {
            loginActiveRef.current = false
            clearLoginPoll()
            setLoginFlow(null)
            setLoginRemainingSec(0)
            setAuthError((prev) => ({ ...prev, [provider]: null }))
            await fetchAuthStatus()
            await fetchAgents()
            onAgentsChanged?.()
            return
          }

          // denied | expired
          loginActiveRef.current = false
          clearLoginPoll()
          const msg =
            data.status === 'denied'
              ? 'Authorization denied. You can try again.'
              : 'Code expired. Please try again.'
          setLoginFlow((prev) => (prev ? { ...prev, error: msg } : null))
        } catch (error) {
          if (!loginActiveRef.current) return
          console.error('Auth poll failed:', error)
          // Retry on network blips
          schedulePoll(provider, intervalSec)
        }
      }, delay)
    },
    [clearLoginPoll, fetchAuthStatus, fetchAgents, onAgentsChanged],
  )

  const handleStartLogin = async (provider: OAuthProvider) => {
    cancelLoginFlow()
    setAuthBusy((prev) => ({ ...prev, [provider]: 'start' }))
    setAuthError((prev) => ({ ...prev, [provider]: null }))
    try {
      const res = await fetch(
        `${apiUrl()}/auth/${provider}/start`,
        { method: 'POST' },
      )
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      const data: DeviceCodeStart = await res.json()
      const expiresAt = Date.now() + Math.max(1, data.expires_in) * 1000
      const interval = Math.max(1, data.interval || 5)
      loginActiveRef.current = true
      setLoginFlow({
        provider,
        userCode: data.user_code,
        verificationUri: data.verification_uri,
        interval,
        expiresAt,
        error: null,
      })
      setLoginRemainingSec(Math.max(0, data.expires_in))
      schedulePoll(provider, interval)
    } catch (error) {
      console.error('Failed to start auth:', error)
      setAuthError((prev) => ({
        ...prev,
        [provider]: error instanceof Error ? error.message : 'Failed to start sign-in',
      }))
    } finally {
      setAuthBusy((prev) => ({ ...prev, [provider]: null }))
    }
  }

  const handleLogout = async (provider: OAuthProvider) => {
    if (loginFlow?.provider === provider) cancelLoginFlow()
    setAuthBusy((prev) => ({ ...prev, [provider]: 'logout' }))
    setAuthError((prev) => ({ ...prev, [provider]: null }))
    try {
      const res = await fetch(
        `${apiUrl()}/auth/${provider}/logout`,
        { method: 'POST' },
      )
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      await fetchAuthStatus()
      await fetchAgents()
      onAgentsChanged?.()
    } catch (error) {
      console.error('Failed to logout:', error)
      setAuthError((prev) => ({
        ...prev,
        [provider]: error instanceof Error ? error.message : 'Failed to sign out',
      }))
    } finally {
      setAuthBusy((prev) => ({ ...prev, [provider]: null }))
    }
  }

  const handleCopyUserCode = async () => {
    if (!loginFlow?.userCode) return
    try {
      await navigator.clipboard.writeText(loginFlow.userCode)
      setCodeCopied(true)
      setTimeout(() => setCodeCopied(false), 2000)
    } catch {
      // Fallback for restricted clipboard
      try {
        const ta = document.createElement('textarea')
        ta.value = loginFlow.userCode
        ta.style.position = 'fixed'
        ta.style.left = '-9999px'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
        setCodeCopied(true)
        setTimeout(() => setCodeCopied(false), 2000)
      } catch {
        setAuthError((prev) => ({
          ...prev,
          [loginFlow.provider]: 'Could not copy code',
        }))
      }
    }
  }

  const handleSetBacking = async (
    agentId: string,
    provider: OAuthProvider | null,
  ) => {
    setBusy(agentId, 'backing')
    setErr(agentId, null)
    try {
      const res = await fetch(`${apiUrl()}/personas/backing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent_id: agentId, provider }),
      })
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      await afterPersonaChange(
        agentId,
        provider === 'xai'
          ? 'Backed by xAI login'
          : provider === 'openai'
            ? 'Backed by OpenAI login'
            : 'Using default provider',
      )
    } catch (error) {
      console.error('Failed to set persona backing:', error)
      setErr(agentId, error instanceof Error ? error.message : 'Failed to set backing')
    } finally {
      setBusy(agentId, null)
    }
  }

  const formatRemaining = (sec: number) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  const isSignedIn = (provider: OAuthProvider) => !!authStatus?.[provider]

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
      const res = await fetch(`${apiUrl()}/personas`, {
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
        `${apiUrl()}/personas/${agentId}/avatar`,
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
        `${apiUrl()}/personas/${agentId}/avatar/generate`,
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
      const res = await fetch(`${apiUrl()}/personas/${agentId}`, {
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

  const applyTuningResult = (agentId: string, body: { tuning?: PersonaTuningState | null }) => {
    if (body?.tuning) {
      setTuning((prev) => ({ ...prev, [agentId]: body.tuning as PersonaTuningState }))
      setOverlayDrafts((prev) => ({ ...prev, [agentId]: body.tuning?.overlay ?? '' }))
    }
  }

  const handleSetMode = async (agentId: string, mode: PersonaMode) => {
    setBusy(agentId, 'tuning')
    setErr(agentId, null)
    try {
      const res = await fetch(`${apiUrl()}/personas/${agentId}/tuning`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      applyTuningResult(agentId, await res.json())
      setOk(agentId, mode === 'self_tune' ? 'Self-tuning on' : mode === 'user' ? 'Custom traits' : 'Reset to default')
    } catch (error) {
      setErr(agentId, error instanceof Error ? error.message : 'Update failed')
    } finally {
      setBusy(agentId, null)
    }
  }

  const handleSaveOverlay = async (agentId: string) => {
    setBusy(agentId, 'tuning')
    setErr(agentId, null)
    try {
      const res = await fetch(`${apiUrl()}/personas/${agentId}/tuning`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overlay: overlayDrafts[agentId] ?? '' }),
      })
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      applyTuningResult(agentId, await res.json())
      setOk(agentId, 'Traits saved')
    } catch (error) {
      setErr(agentId, error instanceof Error ? error.message : 'Save failed')
    } finally {
      setBusy(agentId, null)
    }
  }

  const handleResolveProposal = async (agentId: string, approve: boolean) => {
    setBusy(agentId, approve ? 'approve' : 'reject')
    setErr(agentId, null)
    try {
      const res = await fetch(
        `${apiUrl()}/personas/${agentId}/tuning/resolve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approve }),
        },
      )
      if (!res.ok) throw new Error(await parseErrorDetail(res))
      applyTuningResult(agentId, await res.json())
      setOk(agentId, approve ? 'Adjustment adopted' : 'Adjustment declined')
    } catch (error) {
      setErr(agentId, error instanceof Error ? error.message : 'Failed')
    } finally {
      setBusy(agentId, null)
    }
  }

  const writeKeys = async (method: 'POST' | 'DELETE') => {
    setKeysBusy(true)
    setKeyError(null)
    setSaveSuccess(false)
    try {
      const response = await fetch(`${apiUrl()}/api-keys`, {
        method,
        ...(method === 'POST' && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(localKeys),
        }),
      })
      if (!response.ok) {
        throw new Error(response.status === 403
          ? 'Open Orchestra on the host computer to manage API keys.'
          : 'Could not update API keys. Try again.')
      }
      setStoredKeys(method === 'POST')
      setLocalKeys(emptyKeys)
      setUploadSuccess(false)
      setSaveSuccess(method === 'POST')
      if (process.env.NEXT_PUBLIC_DESKTOP === '1' && method === 'POST') onClose()
      void fetchAgents()
      onAgentsChanged?.()
    } catch (error) {
      setKeyError(error instanceof Error ? error.message : 'Could not update API keys.')
    } finally {
      setKeysBusy(false)
    }
  }

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setKeyError(null)
    setUploadSuccess(false)
    try {
      const imported: Partial<typeof emptyKeys> = {}
      for (const line of (await file.text()).split('\n')) {
        const [name, ...valueParts] = line.split('=')
        const field = keyFields[name.trim() as keyof typeof keyFields]
        const value = valueParts.join('=').trim().replace(/^["']|["']$/g, '')
        if (typeof field === 'string' && value) imported[field] = value
      }
      if (Object.keys(imported).length === 0) {
        throw new Error('The file contains no supported provider keys.')
      }
      setLocalKeys(previous => ({ ...previous, ...imported }))
      setUploadSuccess(true)
    } catch (error) {
      setKeyError(error instanceof Error ? error.message : 'Could not read the .env file.')
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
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
      const res = await fetch(`${apiUrl()}/providers`, {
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
      const res = await fetch(`${apiUrl()}/providers/${agentId}`, {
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

  const hasAnyKeys = Object.values(localKeys).some(value => value.trim())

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

          {keyError && <p role="alert" className="mx-6 mt-4 text-sm text-red-400">{keyError}</p>}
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
                <span className="text-sm text-blue-500">.env keys loaded. Save Settings to apply them.</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Body */}
          <div className="p-6 space-y-6">
            <nav aria-label="Provider settings sections" className="flex flex-wrap gap-2">
              <a href="#provider-api-keys" className="btn-secondary px-3 py-2 text-xs">API keys</a>
              <a href="#local-model-settings" className="btn-secondary px-3 py-2 text-xs">Local model</a>
              <a href="#provider-sign-in" className="btn-secondary px-3 py-2 text-xs">Subscription sign-in</a>
              <a href="#provider-agent-backing" className="btn-secondary px-3 py-2 text-xs">Agent backing</a>
            </nav>
            <LocalModelSettings agents={personas} onChanged={() => {
              void fetchAgents()
              onAgentsChanged?.()
            }} />
            {process.env.NEXT_PUBLIC_DESKTOP !== '1' && <ControlPanel />}
            {/* Info box */}
            <div id="provider-api-keys" className="theme-card p-4 border-l-4" style={{ borderLeftColor: 'var(--theme-accent)' }}>
              <div className="flex gap-3">
                <AlertCircle className="w-5 h-5 text-[var(--theme-accent)] flex-shrink-0 mt-0.5" />
                <div className="text-sm text-[var(--theme-text-dim)]">
                  <p className="mb-2">
                    Orchestra saves API keys on the host computer and uses them to call your model providers.
                  </p>
                  <p>
                    To start an AI conversation, add an API key or assign a subscription to an agent.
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

            {/* Subscription Sign-In (device-code OAuth) */}
            <div id="provider-sign-in" className="space-y-4 pt-2 border-t border-[var(--theme-border)]">
              <div className="flex items-start gap-2">
                <Shield className="w-4 h-4 text-[var(--theme-accent)] mt-0.5 flex-shrink-0" />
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
                    Subscription Sign-In
                  </h3>
                  <p className="text-[11px] text-[var(--theme-text-dim)] mt-1 leading-relaxed">
                    Use a SuperGrok or ChatGPT subscription instead of (or alongside) API keys.
                    After signing in, choose the login under Backing for each agent you want it to run. You can use the same login for multiple agents.
                  </p>
                </div>
              </div>

              {authStatusLoading && !authStatus && (
                <p className="text-xs text-[var(--theme-text-dim)] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Checking sign-in status…
                </p>
              )}

              <div className="space-y-3">
                {oauthProviders.map((op) => {
                  const signedIn = isSignedIn(op.id)
                  const busy = authBusy[op.id]
                  const rowError = authError[op.id]
                  const flow = loginFlow?.provider === op.id ? loginFlow : null

                  return (
                    <div key={op.id} className="theme-card p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-3 h-3 rounded-full flex-shrink-0"
                              style={{ backgroundColor: op.color }}
                            />
                            <span className="text-sm font-medium text-[var(--theme-text)]">
                              {op.name}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] mt-1.5 leading-relaxed ${
                              op.caution
                                ? 'text-amber-400/90'
                                : 'text-[var(--theme-text-dim)]'
                            }`}
                          >
                            {op.note}
                          </p>
                        </div>

                        {signedIn && !flow ? (
                          <div className="flex flex-col items-end gap-2 flex-shrink-0">
                            <span className="inline-flex items-center gap-1.5 text-xs text-green-500 font-medium">
                              <Check className="w-3.5 h-3.5" />
                              Connected
                            </span>
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => handleLogout(op.id)}
                              className="btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {busy === 'logout' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <LogOut className="w-3.5 h-3.5" />
                              )}
                              Sign out
                            </button>
                          </div>
                        ) : !flow ? (
                          <button
                            type="button"
                            disabled={!!busy || !!loginFlow}
                            onClick={() => handleStartLogin(op.id)}
                            className="btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 disabled:opacity-50 flex-shrink-0"
                          >
                            {busy === 'start' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <LogIn className="w-3.5 h-3.5" />
                            )}
                            Sign in
                          </button>
                        ) : null}
                      </div>

                      {/* Device-code flow card */}
                      {flow && (
                        <div className="rounded border border-[var(--theme-border)] bg-[var(--theme-bg)]/50 p-3 space-y-3">
                          {!flow.error ? (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
                                  Enter this code
                                </span>
                                <span className="text-[10px] font-mono text-[var(--theme-text-dim)]">
                                  {loginRemainingSec > 0
                                    ? `Expires in ${formatRemaining(loginRemainingSec)}`
                                    : 'Expired'}
                                </span>
                              </div>
                              <div className="flex items-center justify-center gap-2">
                                <code className="text-2xl sm:text-3xl font-mono font-bold tracking-[0.2em] text-[var(--theme-text)] select-all">
                                  {flow.userCode}
                                </code>
                                <button
                                  type="button"
                                  onClick={handleCopyUserCode}
                                  className="btn-secondary p-2 flex-shrink-0"
                                  title="Copy code"
                                >
                                  {codeCopied ? (
                                    <Check className="w-4 h-4 text-green-500" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
                                <a
                                  href={flow.verificationUri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs text-[var(--theme-accent)] hover:underline inline-flex items-center gap-1.5"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  Open verification page
                                </a>
                                <span className="text-xs text-[var(--theme-text-dim)] inline-flex items-center gap-1.5">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  Waiting for approval…
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={cancelLoginFlow}
                                className="btn-secondary w-full py-1.5 text-xs"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-xs text-red-400 flex items-center gap-1.5">
                                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                {flow.error}
                              </p>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleStartLogin(op.id)}
                                  className="btn-secondary flex-1 py-1.5 text-xs flex items-center justify-center gap-1.5"
                                >
                                  <LogIn className="w-3.5 h-3.5" />
                                  Retry
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelLoginFlow}
                                  className="btn-secondary flex-1 py-1.5 text-xs"
                                >
                                  Dismiss
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {rowError && !flow && (
                        <p className="text-xs text-red-400 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                          {rowError}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Cast — persona names & avatars */}
            <div id="provider-agent-backing" className="space-y-4 pt-2 border-t border-[var(--theme-border)]">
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
                          <div className="flex items-center gap-2 flex-wrap">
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
                            {persona.oauth_provider === 'xai' && (
                              <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-green-500/15 text-green-500 uppercase tracking-wide">
                                via xAI login
                              </span>
                            )}
                            {persona.oauth_provider === 'openai' && (
                              <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-green-500/15 text-green-500 uppercase tracking-wide">
                                via OpenAI login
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

                          {/* Subscription backing */}
                          <div className="space-y-1">
                            <label className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
                              Backing
                            </label>
                            <div className="flex items-center gap-2">
                              <select
                                value={
                                  persona.oauth_provider === 'xai' ||
                                  persona.oauth_provider === 'openai'
                                    ? persona.oauth_provider
                                    : ''
                                }
                                disabled={isBusy}
                                onChange={(e) => {
                                  const v = e.target.value
                                  handleSetBacking(
                                    persona.id,
                                    v === 'xai' || v === 'openai' ? v : null,
                                  )
                                }}
                                className="theme-input flex-1 text-xs min-w-0 disabled:opacity-50"
                              >
                                <option value="">Default</option>
                                <option value="xai" disabled={!isSignedIn('xai')}>
                                  xAI login{!isSignedIn('xai') ? ' (sign in first)' : ''}
                                </option>
                                <option value="openai" disabled={!isSignedIn('openai')}>
                                  OpenAI login{!isSignedIn('openai') ? ' (sign in first)' : ''}
                                </option>
                              </select>
                              {busy === 'backing' && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--theme-text-dim)] flex-shrink-0" />
                              )}
                            </div>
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

                      {/* Character: how this persona's traits evolve */}
                      {(() => {
                        const t = tuning[persona.id]
                        const mode: PersonaMode = t?.mode ?? 'default'
                        const proposal = t?.proposed
                        const firstName = (nameDrafts[persona.id] || persona.name).split(' ')[0]
                        const MODES: { id: PersonaMode; label: string; hint: string }[] = [
                          { id: 'default', label: 'As written', hint: 'Ships in character' },
                          { id: 'user', label: 'Custom', hint: 'You shape the traits' },
                          { id: 'self_tune', label: 'Self-tuning', hint: 'Evolves, you approve' },
                        ]
                        return (
                          <div className="pt-3 mt-1 border-t border-[var(--theme-border)] space-y-2.5">
                            <div className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
                                Character
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {MODES.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSetMode(persona.id, m.id)}
                                  title={m.hint}
                                  className={`rounded-md px-2 py-1.5 text-xs transition-colors disabled:opacity-50 border ${
                                    mode === m.id
                                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/10 text-[var(--theme-text)]'
                                      : 'border-[var(--theme-border)] text-[var(--theme-text-dim)] hover:text-[var(--theme-text)]'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>

                            {mode === 'user' && (
                              <div className="space-y-1.5">
                                <textarea
                                  value={overlayDrafts[persona.id] ?? ''}
                                  onChange={(e) =>
                                    setOverlayDrafts((prev) => ({ ...prev, [persona.id]: e.target.value }))
                                  }
                                  placeholder={`How is ${firstName} different now? e.g. "leads with data before the story, warmer toward newcomers"`}
                                  rows={2}
                                  maxLength={600}
                                  disabled={isBusy}
                                  className="theme-input w-full text-xs resize-none"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSaveOverlay(persona.id)}
                                  className="btn-secondary w-full py-1.5 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  {busy === 'tuning' ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Save className="w-3.5 h-3.5" />
                                  )}
                                  Save traits
                                </button>
                              </div>
                            )}

                            {mode === 'self_tune' && !proposal && (
                              <p className="text-[11px] text-[var(--theme-text-dim)] leading-relaxed">
                                After each show, {firstName} proposes one small adjustment to
                                itself. You&apos;ll get to approve it here.
                                {t?.overlay ? ` Currently: “${t.overlay}”` : ''}
                              </p>
                            )}

                            {proposal && (
                              <div className="rounded-md border border-[var(--theme-accent)]/40 bg-[var(--theme-accent)]/5 p-2.5 space-y-2">
                                <p className="text-[11px] text-[var(--theme-text)] leading-relaxed">
                                  <span className="font-semibold">{firstName} wants to evolve:</span>{' '}
                                  <span className="italic">“{proposal}”</span>
                                </p>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleResolveProposal(persona.id, true)}
                                    className="btn-secondary flex-1 py-1.5 text-xs flex items-center justify-center gap-1.5 text-green-500 hover:bg-green-500/10 disabled:opacity-50"
                                  >
                                    {busy === 'approve' ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" />
                                    )}
                                    Adopt
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleResolveProposal(persona.id, false)}
                                    className="btn-secondary flex-1 py-1.5 text-xs flex items-center justify-center gap-1.5 text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                                  >
                                    {busy === 'reject' ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <X className="w-3.5 h-3.5" />
                                    )}
                                    Decline
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })()}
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

            {/* Updates */}
            <div className="theme-card p-4 space-y-3">
              <div className="flex items-start gap-2">
                <RefreshCw className="w-4 h-4 text-[var(--theme-accent)] mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--theme-text)]">Updates</h3>
                  <p className="text-xs text-[var(--theme-text-dim)] mt-1">
                    {appVersion && <>Current version <span className="font-mono">v{appVersion}</span>. </>}Checks GitHub
                    Releases. Automatic mode only notifies — you still confirm install.
                  </p>
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm text-[var(--theme-text)] cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={updatesAutomatic}
                  onChange={(e) => handleToggleAutomaticUpdates(e.target.checked)}
                />
                <span>
                  Check for updates automatically when Orchestra opens
                  <span className="block text-xs text-[var(--theme-text-dim)] mt-0.5">
                    Off = manual only. On = soft check at launch; never silent force-install.
                  </span>
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  disabled={updatesBusy}
                  className="btn-secondary px-3 py-2 text-sm flex items-center gap-2 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updatesBusy ? 'animate-spin' : ''}`} />
                  {updatesBusy ? 'Checking…' : 'Check for updates'}
                </button>
                {updateReleaseUrl && (
                  <>
                    <a
                      href={updateReleaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary px-3 py-2 text-sm inline-flex items-center gap-1.5"
                    >
                      Download update
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {process.env.NEXT_PUBLIC_DESKTOP !== '1' && <button
                      type="button"
                      className="btn-primary px-3 py-2 text-sm"
                      onClick={async () => {
                        setUpdatesMessage('Quitting… open Orchestra again after it closes.')
                        try {
                          await fetch(`${apiUrl()}/updates/quit`, { method: 'POST' })
                        } catch {
                          /* connection drops when the process exits */
                        }
                        try {
                          window.close()
                        } catch {
                          /* ignore */
                        }
                      }}
                    >
                      Quit app to reopen
                    </button>}
                  </>
                )}
              </div>
              {updatesMessage && (
                <p className="text-xs text-green-500 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 flex-shrink-0" />
                  {updatesMessage}
                </p>
              )}
              {updatesError && (
                <p className="text-xs text-red-400 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  {updatesError}
                </p>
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
              onClick={() => {
                if (confirm('Clear all saved API keys?')) void writeKeys('DELETE')
              }}
              disabled={keysBusy || !storedKeys}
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
                onClick={() => void writeKeys('POST')}
                disabled={keysBusy || !hasAnyKeys}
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
                    <span>{keysBusy ? 'Saving…' : 'Save Settings'}</span>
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

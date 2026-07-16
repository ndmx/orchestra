'use client'

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

export interface ApiKeys {
  openai: string
  anthropic: string
  google: string
  xai: string
  heygen: string
}

interface ApiKeysContextType {
  apiKeys: ApiKeys
  updateApiKeys: (keys: Partial<ApiKeys>) => void
  clearApiKeys: () => void
  hasRequiredKeys: () => boolean
  loadFromEnv: (envContent: string) => void
}

const ApiKeysContext = createContext<ApiKeysContextType | undefined>(undefined)

const defaultKeys: ApiKeys = {
  openai: '',
  anthropic: '',
  google: '',
  xai: '',
  heygen: '',
}

type ServerKeyStatus = Record<keyof ApiKeys, boolean>

const noServerKeys: ServerKeyStatus = {
  openai: false,
  anthropic: false,
  google: false,
  xai: false,
  heygen: false,
}

export function ApiKeysProvider({ children }: { children: ReactNode }) {
  // Keys live in memory only — never localStorage. The conductor holds them
  // process-locally; after a page reload the fields are empty but the server
  // still has usable keys, reported by /api-keys/status (booleans only).
  const [apiKeys, setApiKeys] = useState<ApiKeys>(defaultKeys)
  const [serverKeys, setServerKeys] = useState<ServerKeyStatus>(noServerKeys)

  const refreshServerStatus = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api-keys/status`)
      if (response.ok) {
        setServerKeys({ ...noServerKeys, ...(await response.json()) })
      }
    } catch (error) {
      console.error('Failed to fetch key status:', error)
    }
  }

  useEffect(() => {
    refreshServerStatus()
  }, [])

  const updateApiKeys = (keys: Partial<ApiKeys>) => {
    setApiKeys(prev => ({ ...prev, ...keys }))
  }

  const clearApiKeys = async () => {
    setApiKeys(defaultKeys)
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api-keys`, { method: 'DELETE' })
    } catch (error) {
      console.error('Failed to clear server keys:', error)
    }
    refreshServerStatus()
  }

  const hasRequiredKeys = () => {
    // At least one AI provider key, either entered this session or already
    // usable server-side (env file or an earlier save this process).
    const local = !!(apiKeys.openai || apiKeys.anthropic || apiKeys.google || apiKeys.xai)
    const server = serverKeys.openai || serverKeys.anthropic || serverKeys.google || serverKeys.xai
    return local || server
  }

  const loadFromEnv = (envContent: string) => {
    const lines = envContent.split('\n')
    const parsed: Partial<ApiKeys> = {}

    lines.forEach(line => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) return

      const [key, ...valueParts] = trimmed.split('=')
      const value = valueParts.join('=').trim().replace(/^["']|["']$/g, '')

      if (key === 'OPENAI_API_KEY') parsed.openai = value
      else if (key === 'ANTHROPIC_API_KEY') parsed.anthropic = value
      else if (key === 'GOOGLE_API_KEY') parsed.google = value
      else if (key === 'XAI_API_KEY') parsed.xai = value
      else if (key === 'HEYGEN_API_KEY') parsed.heygen = value
    })

    updateApiKeys(parsed)
  }

  return (
    <ApiKeysContext.Provider
      value={{
        apiKeys,
        updateApiKeys,
        clearApiKeys,
        hasRequiredKeys,
        loadFromEnv,
      }}
    >
      {children}
    </ApiKeysContext.Provider>
  )
}

export function useApiKeys() {
  const context = useContext(ApiKeysContext)
  if (!context) {
    throw new Error('useApiKeys must be used within ApiKeysProvider')
  }
  return context
}

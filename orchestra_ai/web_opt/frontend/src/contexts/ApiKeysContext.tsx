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

const STORAGE_KEY = 'orchestra_api_keys'

const defaultKeys: ApiKeys = {
  openai: '',
  anthropic: '',
  google: '',
  xai: '',
  heygen: '',
}

export function ApiKeysProvider({ children }: { children: ReactNode }) {
  const [apiKeys, setApiKeys] = useState<ApiKeys>(defaultKeys)

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        setApiKeys({ ...defaultKeys, ...parsed })
      }
    } catch (error) {
      console.error('Failed to load API keys:', error)
    }
  }, [])

  const updateApiKeys = (keys: Partial<ApiKeys>) => {
    setApiKeys(prev => {
      const updated = { ...prev, ...keys }
      // Save to localStorage
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
      } catch (error) {
        console.error('Failed to save API keys:', error)
      }
      return updated
    })
  }

  const clearApiKeys = () => {
    setApiKeys(defaultKeys)
    localStorage.removeItem(STORAGE_KEY)
  }

  const hasRequiredKeys = () => {
    // At least one AI provider key must be set
    return !!(apiKeys.openai || apiKeys.anthropic || apiKeys.google || apiKeys.xai)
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

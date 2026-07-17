'use client'

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

// Two looks are OFFERED: Podcast (warm broadcast) and Mission Control (dark ops).
// The union still names the retired 'cyberpunk'/'glass-morphism' so the many
// legacy `theme === 'cyberpunk'` branches across components stay type-valid as
// unreachable dead code (a follow-up can prune them). THEMES/VALID gate what the
// switcher can actually select, so those looks are unreachable at runtime.
export type ThemeName = 'mission-control' | 'podcast-studio' | 'cyberpunk' | 'glass-morphism'

interface ThemeConfig {
  id: ThemeName
  name: string
  description: string
  icon: string
}

export const THEMES: ThemeConfig[] = [
  { id: 'podcast-studio', name: 'Podcast', description: 'Warm broadcast look', icon: '🎙️' },
  { id: 'mission-control', name: 'Mission Control', description: 'Dark ops interface', icon: '🛰️' },
]

const DEFAULT_THEME: ThemeName = 'podcast-studio'
const VALID = new Set(THEMES.map((t) => t.id))

interface ThemeContextType {
  theme: ThemeName
  setTheme: (theme: ThemeName) => void
  themes: ThemeConfig[]
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(DEFAULT_THEME)

  useEffect(() => {
    // Restore a saved choice, but only if it's still a valid theme (a stale
    // 'glass-morphism'/'cyberpunk' falls back to the default).
    const saved = localStorage.getItem('orchestra-theme') as ThemeName | null
    if (saved && VALID.has(saved)) setThemeState(saved)
    else localStorage.removeItem('orchestra-theme')
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try { localStorage.setItem('orchestra-theme', theme) } catch { /* ignore */ }
  }, [theme])

  const setTheme = (next: ThemeName) => {
    if (VALID.has(next)) setThemeState(next)
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes: THEMES }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}


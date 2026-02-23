'use client'

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

export type ThemeName = 'mission-control' | 'podcast-studio' | 'cyberpunk' | 'glass-morphism'

interface ThemeConfig {
  id: ThemeName
  name: string
  description: string
  icon: string
}

export const THEMES: ThemeConfig[] = [
  { id: 'mission-control', name: 'Mission Control', description: 'NASA-style dark interface', icon: '🚀' },
  { id: 'podcast-studio', name: 'Podcast Studio', description: 'Warm professional talk show', icon: '🎙️' },
  { id: 'cyberpunk', name: 'Cyberpunk', description: 'Neon futuristic aesthetic', icon: '🌃' },
  { id: 'glass-morphism', name: 'Glass', description: 'Sleek Apple-inspired design', icon: '✨' },
]

interface ThemeContextType {
  theme: ThemeName
  setTheme: (theme: ThemeName) => void
  themes: ThemeConfig[]
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>('mission-control')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const saved = localStorage.getItem('orchestra-theme') as ThemeName
    if (saved && THEMES.some(t => t.id === saved)) {
      setThemeState(saved)
    }
  }, [])

  useEffect(() => {
    if (mounted) {
      document.documentElement.setAttribute('data-theme', theme)
      localStorage.setItem('orchestra-theme', theme)
    }
  }, [theme, mounted])

  const setTheme = (newTheme: ThemeName) => {
    setThemeState(newTheme)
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


'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Palette, X, Check } from 'lucide-react'
import { useTheme, THEMES, ThemeName } from '@/contexts/ThemeContext'

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      {/* Floating button */}
      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full flex items-center justify-center
                   bg-gradient-to-br from-purple-500 to-pink-500 text-white shadow-lg
                   hover:shadow-xl transition-shadow"
        style={{
          boxShadow: '0 4px 30px rgba(168, 85, 247, 0.4)'
        }}
      >
        <Palette className="w-6 h-6" />
      </motion.button>

      {/* Modal */}
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
            />

            {/* Modal content */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="fixed z-50 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
                         w-full max-w-lg p-6 rounded-2xl bg-white dark:bg-gray-900 shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Choose Theme</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    Select your preferred visual style
                  </p>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>

              {/* Theme grid */}
              <div className="grid grid-cols-2 gap-4">
                {THEMES.map((t) => (
                  <ThemeCard
                    key={t.id}
                    theme={t}
                    isSelected={theme === t.id}
                    onSelect={() => {
                      setTheme(t.id)
                      setTimeout(() => setIsOpen(false), 300)
                    }}
                  />
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}

function ThemeCard({ 
  theme, 
  isSelected, 
  onSelect 
}: { 
  theme: typeof THEMES[0]
  isSelected: boolean
  onSelect: () => void 
}) {
  const previews: Record<ThemeName, { bg: string; accent: string; text: string }> = {
    'mission-control': { bg: '#030712', accent: '#00ffd5', text: '#e2e8f0' },
    'podcast-studio': { bg: '#1a1814', accent: '#f59e0b', text: '#f5f0e8' },
    'cyberpunk': { bg: '#0a0a0f', accent: '#ff0066', text: '#e0e0e8' },
    'glass-morphism': { bg: '#f5f5f7', accent: '#0071e3', text: '#1d1d1f' },
  }

  const preview = previews[theme.id]

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onSelect}
      className={`
        relative p-4 rounded-xl text-left transition-all
        ${isSelected 
          ? 'ring-2 ring-purple-500 ring-offset-2' 
          : 'hover:bg-gray-50 dark:hover:bg-gray-800'}
      `}
      style={{ backgroundColor: preview.bg }}
    >
      {/* Selected check */}
      {isSelected && (
        <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-purple-500 flex items-center justify-center">
          <Check className="w-4 h-4 text-white" />
        </div>
      )}

      {/* Theme preview */}
      <div className="mb-3">
        <span className="text-2xl">{theme.icon}</span>
      </div>

      {/* Theme info */}
      <h3 
        className="font-semibold text-sm mb-1"
        style={{ color: preview.text }}
      >
        {theme.name}
      </h3>
      <p 
        className="text-xs opacity-70"
        style={{ color: preview.text }}
      >
        {theme.description}
      </p>

      {/* Accent color indicator */}
      <div 
        className="mt-3 h-1 rounded-full"
        style={{ backgroundColor: preview.accent }}
      />
    </motion.button>
  )
}


/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Mission Control theme
        mc: {
          bg: '#030712',
          surface: '#0a0f1c',
          panel: '#111827',
          border: '#1e3a5f',
          'border-glow': '#0ea5e9',
          text: '#e2e8f0',
          'text-dim': '#64748b',
          'text-bright': '#f8fafc',
          accent: '#00ffd5',
          warning: '#fbbf24',
          danger: '#ef4444',
          success: '#22c55e',
        },
        // Agent colors
        agent: {
          alex: '#ef4444',
          pat: '#3b82f6',
          elena: '#a855f7',
          rico: '#22c55e',
          leo: '#f59e0b',
          guest: '#00ffd5',
        },
        // Legacy orchestra colors (for compatibility)
        orchestra: {
          bg: '#030712',
          surface: '#0a0f1c',
          card: '#111827',
          border: '#1e3a5f',
          text: '#e2e8f0',
          muted: '#64748b',
          accent: '#00ffd5',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Helvetica Neue', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace'],
        display: ['Orbitron', 'monospace'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'pulse-fast': 'pulse 1s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'slide-up': 'slideUp 0.3s ease-out',
        'fade-in': 'fadeIn 0.2s ease-out',
        'glow': 'glow 2s ease-in-out infinite',
        'scan': 'scan 2s linear infinite',
      },
      keyframes: {
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        glow: {
          '0%, 100%': { 
            boxShadow: '0 0 5px currentColor, 0 0 10px currentColor',
            opacity: '1'
          },
          '50%': { 
            boxShadow: '0 0 20px currentColor, 0 0 30px currentColor',
            opacity: '0.8'
          },
        },
        scan: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
      },
      boxShadow: {
        'glow-sm': '0 0 10px rgba(0, 255, 213, 0.3)',
        'glow': '0 0 20px rgba(0, 255, 213, 0.4)',
        'glow-lg': '0 0 30px rgba(0, 255, 213, 0.5)',
      },
    },
  },
  plugins: [],
}

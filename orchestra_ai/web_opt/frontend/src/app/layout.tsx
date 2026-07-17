import type { Metadata } from 'next'
import './globals.css'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { ApiKeysProvider } from '@/contexts/ApiKeysContext'

export const metadata: Metadata = {
  title: 'Orchestra — Live',
  description: 'A room of distinct voices, thinking out loud about whatever you bring them.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Loaded at runtime (no build-time fetch) so the stage has real
            typographic character instead of falling back to monospace. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen" suppressHydrationWarning>
        <ThemeProvider>
          <ApiKeysProvider>
            {children}
          </ApiKeysProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}

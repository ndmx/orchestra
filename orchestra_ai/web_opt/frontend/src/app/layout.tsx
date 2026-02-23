import type { Metadata } from 'next'
import './globals.css'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { ApiKeysProvider } from '@/contexts/ApiKeysContext'

export const metadata: Metadata = {
  title: 'Orchestra - Multi-Agent AI Discussion',
  description: 'A panel of AI agents discussing topics together',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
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

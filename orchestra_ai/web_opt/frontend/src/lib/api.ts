/** Conductor address. A saved value lets this page talk to a conductor on another computer. */

export function apiUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem('orchestra-api-url')
    if (saved && saved.trim()) return saved.trim().replace(/\/$/, '')
  }
  return (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
}

export function wsUrl(): string {
  const http = apiUrl()
  if (http.startsWith('https://')) return `wss://${http.slice('https://'.length)}`
  if (http.startsWith('http://')) return `ws://${http.slice('http://'.length)}`
  return (process.env.NEXT_PUBLIC_WS_URL || 'ws://127.0.0.1:8000').replace(/\/$/, '')
}

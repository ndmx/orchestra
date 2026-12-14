declare global {
  interface Window { __ORCHESTRA_PATH__?: string }
}

/** Conductor address. A saved value lets this page talk to a conductor on another computer. */

export function apiUrl(): string {
  if (typeof window !== 'undefined') {
    if (window.__ORCHESTRA_PATH__) return window.location.origin + window.__ORCHESTRA_PATH__
    const saved = window.localStorage.getItem('orchestra-api-url')
    if (saved && saved.trim()) return saved.trim().replace(/\/$/, '')
  }
  const env = (process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/$/, '')
  if (env) return env
  if (typeof window !== 'undefined') return window.location.origin
  return 'http://127.0.0.1:8000'
}

export function wsUrl(): string {
  const http = apiUrl()
  if (http.startsWith('https://')) return `wss://${http.slice('https://'.length)}`
  if (http.startsWith('http://')) return `ws://${http.slice('http://'.length)}`
  const env = (process.env.NEXT_PUBLIC_WS_URL || '').trim().replace(/\/$/, '')
  if (env) return env
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${proto}//${window.location.host}`
  }
  return 'ws://127.0.0.1:8000'
}

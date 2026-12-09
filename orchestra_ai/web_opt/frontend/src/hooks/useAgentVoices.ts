'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { apiUrl } from '@/lib/api'

function isHostTab() {
  const url = new URL(apiUrl(), window.location.origin)
  return url.origin === window.location.origin && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}

export function useAgentVoices() {
  const [enabled, setEnabled] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())

  const stop = useCallback(() => {
    controller.current?.abort()
    controller.current = null
    queue.current = Promise.resolve()
    setEnabled(false)
    setSpeaking(false)
  }, [])

  useEffect(() => () => controller.current?.abort(), [])

  const interrupt = useCallback(() => {
    if (!controller.current) return
    controller.current.abort()
    controller.current = new AbortController()
    queue.current = Promise.resolve()
    setSpeaking(false)
  }, [])

  const toggle = () => {
    if (controller.current) {
      stop()
      return
    }
    controller.current = new AbortController()
    setError('')
    setEnabled(true)
  }

  const enqueue = useCallback((agent: string, content: string, sharedUrl?: string) => {
    const current = controller.current
    const text = content.trim().slice(0, 4000)
    if (!current || (sharedUrl ? isHostTab() : !isHostTab() || !text)) return
    const { signal } = current
    queue.current = queue.current.then(async () => {
      if (signal.aborted) return
      let url: string | undefined
      let audio: HTMLAudioElement | undefined
      const cancel = () => audio?.pause()
      try {
        const response = sharedUrl
          ? await fetch(`${apiUrl()}${sharedUrl}`, { signal })
          : await fetch(`${apiUrl()}/agent-speech`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ agent, text, share: true }),
              signal,
            })
        if (!response.ok) {
          const body = await response.json().catch(() => ({}))
          throw new Error(typeof body.detail === 'string' ? body.detail : 'Could not generate agent audio.')
        }
        const blob = await response.blob()
        if (signal.aborted) return
        url = URL.createObjectURL(blob)
        audio = new Audio(url)
        const player = audio
        setSpeaking(true)
        await new Promise<void>((resolve, reject) => {
          const abort = () => { cancel(); resolve() }
          signal.addEventListener('abort', abort, { once: true })
          const finish = () => {
            signal.removeEventListener('abort', abort)
          }
          player.onended = () => { finish(); resolve() }
          player.onerror = () => { finish(); reject(new Error('Could not play agent audio.')) }
          player.play().catch(() => { finish(); reject(new Error('The browser blocked agent audio playback.')) })
        })
      } catch (failure) {
        if (!signal.aborted) {
          setError(failure instanceof Error ? failure.message : 'Could not play agent audio.')
          stop()
        }
      } finally {
        if (url) URL.revokeObjectURL(url)
        if (controller.current === current) setSpeaking(false)
      }
    })
  }, [stop])

  return { enabled, speaking, error, toggle, enqueue, stop, interrupt }
}

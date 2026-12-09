'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { wsUrl } from '@/lib/api'

type Connection = {
  socket?: WebSocket
  context?: AudioContext
  node?: AudioWorkletNode
  ownedStream?: MediaStream
}

const FRAME_MS = 40
const SPEECH_LEVEL = 0.018
const SPEECH_FRAMES = 3
const PRE_ROLL_FRAMES = 6
const END_PAUSE_MS = 880
const CONTINUATION_PAUSE_MS = 1520
const CONTINUATION = /\b(?:and|because|but|or|so|then|um|uh|the other thing is)[,\s.!?]*$/i

export function useLiveMic({
  localStream,
  onSpeechStart,
  onTurn,
}: {
  localStream: MediaStream | null
  onSpeechStart: () => void
  onTurn: (text: string) => void
}) {
  const [phase, setPhase] = useState<'off' | 'connecting' | 'listening' | 'speaking' | 'transcribing'>('off')
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const connection = useRef<Connection | null>(null)
  const callbacks = useRef({ onSpeechStart, onTurn })
  callbacks.current = { onSpeechStart, onTurn }

  const release = useCallback(() => {
    const active = connection.current
    connection.current = null
    active?.socket?.close()
    active?.node?.disconnect()
    active?.ownedStream?.getTracks().forEach(track => track.stop())
    if (active?.context) void active.context.close().catch(() => {})
  }, [])
  useEffect(() => release, [release])

  const stop = () => {
    release()
    setCaption('')
    setPhase('off')
  }

  const toggle = async () => {
    if (connection.current) {
      stop()
      return
    }
    setError('')
    setCaption('')
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
      setError('Live Mic needs microphone access and AudioWorklet support. Open Orchestra in Chrome.')
      return
    }
    const active: Connection = {}
    connection.current = active
    setPhase('connecting')
    const isCurrent = () => connection.current === active
    try {
      let track = localStream?.getAudioTracks().find(item => item.readyState === 'live' && item.enabled)
      if (!track) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        if (!isCurrent()) {
          stream.getTracks().forEach(item => item.stop())
          return
        }
        active.ownedStream = stream
        track = stream.getAudioTracks()[0]
      }
      if (!track) throw new Error('No microphone track was available.')
      const context = new AudioContext({ sampleRate: 24000 })
      active.context = context
      await context.audioWorklet.addModule('/audio/live-mic.js')
      if (!isCurrent()) return
      const node = new AudioWorkletNode(context, 'orchestra-live-mic')
      active.node = node
      const input = context.createMediaStreamSource(new MediaStream([track]))
      input.connect(node).connect(context.destination)
      await context.resume()
      if (!isCurrent()) return

      const socket = new WebSocket(`${wsUrl()}/ws/live-mic`)
      active.socket = socket
      track.addEventListener('ended', () => {
        if (!isCurrent()) return
        setError('The microphone disconnected.')
        stop()
      }, { once: true })

      let ready = false
      let speaking = false
      let voiced = 0
      let silence = 0
      let frames = 0
      let awaiting = 0
      const preRoll: ArrayBuffer[] = []
      const order: string[] = []
      const partial = new Map<string, string>()
      const finals = new Map<string, string>()

      const captionText = () => Array.from(partial.values()).join(' ').trim()
      const finishIfReady = () => {
        if (speaking || awaiting > 0) return
        const text = order.map(id => finals.get(id) || '').filter(Boolean).join(' ').trim()
        order.length = 0
        partial.clear()
        finals.clear()
        setPhase('listening')
        setCaption(text)
        if (text) callbacks.current.onTurn(text)
      }

      socket.onmessage = event => {
        if (!isCurrent()) return
        const message = JSON.parse(event.data)
        if (message.type === 'ready') {
          ready = true
          setPhase('listening')
        } else if (message.type === 'error') {
          setError(message.message)
          stop()
        } else if (message.id && message.type === 'committed') {
          if (!order.includes(message.id)) order.push(message.id)
        } else if (message.id && message.type === 'delta' && !finals.has(message.id)) {
          partial.set(message.id, (partial.get(message.id) || '') + message.text)
          setCaption(captionText())
        } else if (message.id && (message.type === 'final' || message.type === 'failed')) {
          if (!order.includes(message.id)) order.push(message.id)
          if (!finals.has(message.id)) awaiting = Math.max(0, awaiting - 1)
          finals.set(message.id, message.type === 'final' ? message.text : '')
          if (message.type === 'failed') setError('That turn could not be transcribed.')
          finishIfReady()
        }
      }
      socket.onclose = () => {
        if (!isCurrent()) return
        setError('Live Mic disconnected. Turn it back on to retry.')
        stop()
      }
      node.port.onmessage = ({ data }: MessageEvent<{ audio: ArrayBuffer; level: number }>) => {
        if (!ready || !isCurrent() || socket.readyState !== WebSocket.OPEN) return
        const heardSpeech = data.level >= SPEECH_LEVEL
        voiced = heardSpeech ? voiced + 1 : 0
        if (!speaking) {
          preRoll.push(data.audio)
          if (preRoll.length > PRE_ROLL_FRAMES) preRoll.shift()
          if (voiced < SPEECH_FRAMES) return
          speaking = true
          frames = preRoll.length
          silence = 0
          setError('')
          setCaption('')
          setPhase('speaking')
          callbacks.current.onSpeechStart()
          for (const audio of preRoll) socket.send(audio)
          preRoll.length = 0
          return
        }
        socket.send(data.audio)
        frames++
        silence = heardSpeech ? 0 : silence + FRAME_MS
        const wait = CONTINUATION.test(captionText()) ? CONTINUATION_PAUSE_MS : END_PAUSE_MS
        if (silence < wait && frames * FRAME_MS < 120_000) return
        speaking = false
        voiced = 0
        awaiting++
        setPhase('transcribing')
        socket.send('commit')
      }
    } catch (failure) {
      if (!isCurrent()) return
      stop()
      setError(failure instanceof Error ? failure.message : 'Could not open Live Mic.')
    }
  }

  return { phase, caption, error, toggle }
}

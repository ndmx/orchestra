'use client'

import { useEffect, useRef, useState } from 'react'
import { Circle, Square } from 'lucide-react'

type Capture = {
  recorder: MediaRecorder
  display: MediaStream
  ownedMic: MediaStream | null
  mixer: AudioContext | null
}

function releaseCapture(display: MediaStream | null, ownedMic: MediaStream | null, mixer: AudioContext | null) {
  display?.getTracks().forEach(track => track.stop())
  ownedMic?.getTracks().forEach(track => track.stop())
  if (mixer) void mixer.close().catch(() => {})
}

export default function StageRecorder({ localStream }: { localStream: MediaStream | null }) {
  const capture = useRef<Capture | null>(null)
  const mounted = useRef(false)
  const [includeMic, setIncludeMic] = useState(false)
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const active = capture.current
      if (!active) return
      if (active.recorder.state !== 'inactive') active.recorder.stop()
      releaseCapture(active.display, active.ownedMic, active.mixer)
      capture.current = null
    }
  }, [])

  const start = async () => {
    setStatus('')
    setError('')
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record the stage. Open Orchestra in Chrome and try again.')
      return
    }
    setBusy(true)
    let display: MediaStream | null = null
    let ownedMic: MediaStream | null = null
    let mixer: AudioContext | null = null

    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: true,
      })
      if (!mounted.current) return
      const tabAudio = display.getAudioTracks()
      let mic = includeMic ? localStream?.getAudioTracks().find(track => track.readyState === 'live' && track.enabled) : undefined
      if (includeMic && !mic) {
        ownedMic = await navigator.mediaDevices.getUserMedia({ audio: true })
        mic = ownedMic.getAudioTracks()[0]
      }
      if (!mounted.current) return

      const recordingStream = new MediaStream(display.getVideoTracks())
      if (mic && tabAudio.length > 0) {
        mixer = new AudioContext()
        const output = mixer.createMediaStreamDestination()
        for (const input of [new MediaStream(tabAudio), new MediaStream([mic])]) {
          const gain = mixer.createGain()
          gain.gain.value = 0.5
          mixer.createMediaStreamSource(input).connect(gain).connect(output)
        }
        await mixer.resume()
        output.stream.getAudioTracks().forEach(track => recordingStream.addTrack(track))
      } else {
        for (const track of mic ? [mic] : tabAudio) recordingStream.addTrack(track)
      }
      if (!mounted.current) return

      const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type =>
        MediaRecorder.isTypeSupported(type)
      )
      const recorder = new MediaRecorder(recordingStream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      let failed = false

      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onerror = () => {
        failed = true
        if (mounted.current) setError('The browser stopped recording because of an error.')
      }
      recorder.onstop = () => {
        releaseCapture(display, ownedMic, mixer)
        if (capture.current?.recorder === recorder) capture.current = null
        if (!mounted.current) return
        setRecording(false)
        setBusy(false)
        if (failed || chunks.length === 0) {
          if (!failed) setError('No video was captured. Try recording again.')
          setStatus('')
          return
        }
        const type = recorder.mimeType || chunks[0].type
        const extension = type.includes('mp4') ? 'mp4' : 'webm'
        const url = URL.createObjectURL(new Blob(chunks, { type }))
        const link = document.createElement('a')
        link.href = url
        link.download = `orchestra-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
        setStatus('Recording download started.')
      }
      display.getVideoTracks().forEach(track => {
        track.addEventListener('ended', () => {
          if (recorder.state !== 'inactive') recorder.stop()
        }, { once: true })
      })
      if (!display.getVideoTracks().some(track => track.readyState === 'live')) {
        throw new Error('Screen sharing ended before the recording started.')
      }

      recorder.start(1000)
      capture.current = { recorder, display, ownedMic, mixer }
      setRecording(true)
      setStatus(`Recording · ${[tabAudio.length > 0 && 'shared audio', mic && 'microphone'].filter(Boolean).join(' + ') || 'video only'}`)
    } catch (failure) {
      if (!mounted.current) return
      if (failure instanceof DOMException && failure.name === 'NotAllowedError') {
        setError('Recording was cancelled or the browser blocked capture.')
      } else {
        setError(failure instanceof Error ? failure.message : 'Could not start recording.')
      }
    } finally {
      if (!capture.current || capture.current.display !== display) releaseCapture(display, ownedMic, mixer)
      if (mounted.current) setBusy(false)
    }
  }

  const stop = () => {
    const recorder = capture.current?.recorder
    if (recorder && recorder.state !== 'inactive') {
      setBusy(true)
      recorder.stop()
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs"
        disabled={busy}
        onClick={recording ? stop : start}
        title={recording ? undefined : 'Choose the Orchestra tab and enable tab audio in the browser capture dialog'}
      >
        {recording ? <Square className="h-3.5 w-3.5 fill-red-400 text-red-400" /> : <Circle className="h-3.5 w-3.5 text-red-400" />}
        {recording ? 'Stop & save' : busy ? 'Starting…' : 'Record'}
      </button>
      {!recording && (
        <label className="flex items-center gap-1 text-xs text-[var(--theme-text-dim)]">
          <input type="checkbox" checked={includeMic} disabled={busy} onChange={event => setIncludeMic(event.target.checked)} />
          Include mic
        </label>
      )}
      {status && <span role="status" className="text-xs text-[var(--theme-text-dim)]">{status}</span>}
      {error && <span role="alert" className="text-xs text-red-400">{error}</span>}
    </div>
  )
}

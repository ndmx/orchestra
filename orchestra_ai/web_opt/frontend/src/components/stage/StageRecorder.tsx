'use client'

import { useEffect, useRef, useState } from 'react'
import { Circle, Square } from 'lucide-react'

type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>

function recordingFilename(extension: string) {
  return `orchestra-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`
}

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
  const [destination, setDestination] = useState<FileSystemFileHandle | null>(null)
  const [canSaveDirectly, setCanSaveDirectly] = useState(false)

  useEffect(() => {
    mounted.current = true
    setCanSaveDirectly(typeof (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker === 'function')
    return () => {
      mounted.current = false
      const active = capture.current
      if (!active) return
      if (active.recorder.state !== 'inactive') active.recorder.stop()
      releaseCapture(active.display, active.ownedMic, active.mixer)
      capture.current = null
    }
  }, [])

  const chooseDestination = async () => {
    const savePicker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker
    if (!savePicker) return
    setError('')
    try {
      setDestination(await savePicker.call(window, {
        suggestedName: recordingFilename('webm'),
        types: [{ description: 'WebM video', accept: { 'video/webm': ['.webm'] } }],
      }))
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) {
        setError('Could not choose a recording file.')
      }
    }
  }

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
    let writer: FileSystemWritableFileStream | null = null

    try {
      const options: DisplayMediaStreamOptions & { preferCurrentTab: boolean } = {
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: true,
        preferCurrentTab: true,
      }
      display = await navigator.mediaDevices.getDisplayMedia(options)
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
      if (destination && !mimeType?.startsWith('video/webm')) {
        throw new Error('This browser cannot write a WebM recording to the selected file.')
      }
      if (destination) writer = await destination.createWritable()
      if (!mounted.current) return
      const recorder = new MediaRecorder(recordingStream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      let failed = false
      let receivedData = false
      let diskWrites = Promise.resolve()

      recorder.ondataavailable = event => {
        if (!event.data.size) return
        receivedData = true
        if (!writer) {
          chunks.push(event.data)
          return
        }
        const file = writer
        diskWrites = diskWrites.then(async () => {
          if (!failed) await file.write(event.data)
        }).catch(() => {
          failed = true
          if (mounted.current) setError('Could not write the recording file.')
          if (recorder.state !== 'inactive') recorder.stop()
        })
      }
      recorder.onerror = () => {
        failed = true
        if (mounted.current) setError('The browser stopped recording because of an error.')
      }
      recorder.onstop = async () => {
        releaseCapture(display, ownedMic, mixer)
        if (capture.current?.recorder === recorder) capture.current = null
        await diskWrites
        if (writer) {
          try {
            if (failed || !receivedData) await writer.abort()
            else await writer.close()
          } catch {
            failed = true
            if (mounted.current) setError('Could not finalize the recording file.')
          }
        }
        if (!mounted.current) return
        setRecording(false)
        setBusy(false)
        if (failed || !receivedData) {
          if (!failed) setError('No video was captured. Try recording again.')
          setStatus('')
          return
        }
        if (destination) {
          setStatus(`Recording saved to ${destination.name}.`)
          setDestination(null)
          return
        }
        const type = recorder.mimeType || chunks[0].type
        const extension = type.includes('mp4') ? 'mp4' : 'webm'
        const url = URL.createObjectURL(new Blob(chunks, { type }))
        const link = document.createElement('a')
        link.href = url
        link.download = recordingFilename(extension)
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
      if (!capture.current || capture.current.display !== display) {
        releaseCapture(display, ownedMic, mixer)
        if (writer) await writer.abort().catch(() => {})
      }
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
        title={recording ? undefined : 'Choose Orchestra and include its audio in the sharing dialog'}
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
      {!recording && canSaveDirectly && (
        <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={busy} onClick={chooseDestination}>
          {destination ? 'Change recording file' : 'Save directly to file'}
        </button>
      )}
      {!recording && destination && <span className="text-xs text-[var(--theme-text-dim)]">{destination.name}</span>}
      {status && <span role="status" className="text-xs text-[var(--theme-text-dim)]">{status}</span>}
      {error && <span role="alert" className="text-xs text-red-400">{error}</span>}
    </div>
  )
}

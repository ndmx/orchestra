'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { Mic, MicOff, Video, VideoOff } from 'lucide-react'
import type { RoomPerson } from '@/hooks/useRoomCall'

interface RoomCallProps {
  roomCode: string | null
  call: {
    people: RoomPerson[]
    inCall: boolean
    micOn: boolean
    cameraOn: boolean
    localStream: MediaStream | null
    error: string | null
    toggleMic: () => void
    toggleCamera: () => void
    leave: () => void
  }
}

export default function RoomCall({ roomCode, call }: RoomCallProps) {
  if (!roomCode) return null
  const { people, inCall, micOn, cameraOn, localStream, error, toggleMic, toggleCamera, leave } = call

  return (
    <div className="mx-3 sm:mx-4 mt-2 rounded-sm border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2">
      <div className="flex items-center gap-3 overflow-x-auto">
        <div className="min-w-0 shrink-0">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
            Room {roomCode}
          </div>
          <div className="text-xs text-[var(--theme-text)]">
            {people.length === 0 ? 'Waiting for someone to join' : `${people.length + 1} on this show`}
          </div>
        </div>

        <Feed
          label="You"
          initial={(typeof window !== 'undefined' ? window.localStorage.getItem('orchestra-display-name') : '') || 'You'}
          stream={localStream}
          muted
          showVideo={cameraOn}
          live={inCall}
          mic={micOn}
        />
        {people.map((person) => (
          <Feed
            key={person.id}
            label={person.name}
            stream={person.stream}
            showVideo={person.camera}
            live={person.inCall}
            failed={person.connection === 'failed'}
            mic={person.mic}
          />
        ))}

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <CallButton pressed={micOn} title={micOn ? 'Mute mic' : 'Turn mic on'} onClick={toggleMic}>
            {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            <span>Mic</span>
          </CallButton>
          <CallButton pressed={cameraOn} title={cameraOn ? 'Turn camera off' : 'Turn camera on'} onClick={toggleCamera}>
            {cameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            <span>Camera</span>
          </CallButton>
          {inCall && (
            <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" onClick={leave}>
              Step off
            </button>
          )}
        </div>
      </div>
      {error && <p className="mt-1 text-[11px] text-red-300">{error}</p>}
    </div>
  )
}

function CallButton({
  pressed,
  title,
  onClick,
  children,
}: {
  pressed: boolean
  title: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={pressed}
      onClick={onClick}
      className="btn-secondary flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
      style={pressed ? { color: 'var(--theme-accent)', borderColor: 'var(--theme-accent)' } : undefined}
    >
      {children}
    </button>
  )
}

function Feed({
  label,
  initial,
  stream,
  muted = false,
  showVideo,
  live,
  failed = false,
  mic = false,
}: {
  label: string
  initial?: string
  stream: MediaStream | null
  muted?: boolean
  showVideo: boolean
  live: boolean
  failed?: boolean
  mic?: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  const visible = showVideo && !!stream?.getVideoTracks().some((track) => track.readyState === 'live' && track.enabled)

  return (
    <div className="flex shrink-0 items-center gap-2">
      <div className="relative h-14 w-20 overflow-hidden rounded-sm bg-black/50">
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          className={visible ? 'h-full w-full object-cover' : 'hidden'}
        />
        {!visible && (
          <div className="flex h-full w-full items-center justify-center font-display text-lg text-[var(--theme-text-dim)]">
            {(initial || label).slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>
      <div className="min-w-0">
        <div className="max-w-[7rem] truncate text-xs text-[var(--theme-text)]">{label}</div>
        <div className="text-[10px] font-mono text-[var(--theme-text-dim)]">
          {failed ? 'No direct path' : live ? (mic ? 'Mic live' : 'On the call') : 'In the room'}
        </div>
      </div>
    </div>
  )
}

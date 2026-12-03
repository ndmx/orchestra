'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A room call. The conductor only introduces the browsers; mic and camera
 * then go directly between them with WebRTC.
 */

const FALLBACK_ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

function iceFromHello(rows: unknown): RTCIceServer[] {
  if (!Array.isArray(rows)) return []
  const servers: RTCIceServer[] = []
  for (const row of rows) {
    if (!row || typeof row.urls !== 'string') continue
    const server: RTCIceServer = { urls: row.urls }
    if (typeof row.username === 'string') server.username = row.username
    if (typeof row.credential === 'string') server.credential = row.credential
    servers.push(server)
  }
  return servers
}

function mediaError(kind: 'audio' | 'video', err: unknown): string {
  const device = kind === 'audio' ? 'microphone' : 'camera'
  if (!window.isSecureContext) return `The ${device} needs localhost or https.`
  const name = err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError') return `Allow the ${device} for this page in the browser settings, then try again.`
  if (name === 'NotFoundError') return `This computer has no ${device}.`
  if (name === 'NotReadableError') return `Another app is using the ${device}.`
  return `Could not open the ${device}.`
}

const CALL_TYPES = new Set(['call_hello', 'peer_joined', 'peer_left', 'peer_state', 'webrtc_signal'])

export function isCallEvent(data: { type?: string }): boolean {
  return CALL_TYPES.has(data?.type || '')
}

export interface RoomPerson {
  id: string
  name: string
  mic: boolean
  camera: boolean
  inCall: boolean
  stream: MediaStream | null
  connection: RTCPeerConnectionState | 'new'
}

interface Slot {
  pc: RTCPeerConnection
  makingOffer: boolean
  ignoreOffer: boolean
  pendingIce: RTCIceCandidateInit[]
}

function displayName(): string {
  if (typeof window === 'undefined') return 'Guest'
  return (window.localStorage.getItem('orchestra-display-name') || 'Guest').slice(0, 24)
}

export function useRoomCall(sendRaw: (payload: Record<string, unknown>) => void) {
  const sendRef = useRef(sendRaw)
  sendRef.current = sendRaw

  const [people, setPeople] = useState<RoomPerson[]>([])
  const [inCall, setInCall] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selfId, setSelfId] = useState<string | null>(null)

  const peopleRef = useRef<RoomPerson[]>([])
  const selfIdRef = useRef<string | null>(null)
  const inCallRef = useRef(false)
  const micRef = useRef(false)
  const cameraRef = useRef(false)
  const localStreamRef = useRef<MediaStream | null>(null)
  const slotsRef = useRef<Map<string, Slot>>(new Map())
  const iceRef = useRef<RTCIceServer[]>(FALLBACK_ICE)

  useEffect(() => {
    peopleRef.current = people
  }, [people])

  const announce = useCallback(() => {
    sendRef.current({
      type: 'call_state',
      name: displayName(),
      mic: micRef.current,
      camera: cameraRef.current,
      in_call: inCallRef.current,
    })
  }, [])

  const closeSlot = useCallback((id: string) => {
    const slot = slotsRef.current.get(id)
    if (!slot) return
    slot.pc.ontrack = null
    slot.pc.onicecandidate = null
    slot.pc.onnegotiationneeded = null
    slot.pc.onconnectionstatechange = null
    slot.pc.close()
    slotsRef.current.delete(id)
  }, [])

  const closeAll = useCallback(() => {
    for (const id of Array.from(slotsRef.current.keys())) closeSlot(id)
  }, [closeSlot])

  const attachLocal = useCallback((pc: RTCPeerConnection) => {
    const stream = localStreamRef.current
    if (!stream) return
    for (const track of stream.getTracks()) {
      if (pc.getSenders().some((sender) => sender.track === track)) continue
      pc.addTrack(track, stream)
    }
  }, [])

  const ensureSlot = useCallback((otherId: string): Slot => {
    const existing = slotsRef.current.get(otherId)
    if (existing && existing.pc.connectionState !== 'closed') return existing
    const pc = new RTCPeerConnection({ iceServers: iceRef.current })
    const slot: Slot = { pc, makingOffer: false, ignoreOffer: false, pendingIce: [] }
    slotsRef.current.set(otherId, slot)

    pc.onicecandidate = (event) => {
      if (!event.candidate || !inCallRef.current) return
      sendRef.current({
        type: 'webrtc_signal',
        to: otherId,
        kind: 'ice',
        candidate: event.candidate.toJSON(),
      })
    }
    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track])
      setPeople((prev) => prev.map((person) => (
        person.id === otherId ? { ...person, stream } : person
      )))
    }
    pc.onconnectionstatechange = () => {
      const connection = pc.connectionState
      setPeople((prev) => prev.map((person) => (
        person.id === otherId ? { ...person, connection } : person
      )))
      if (connection === 'failed' || connection === 'closed') {
        setPeople((prev) => prev.map((person) => (
          person.id === otherId ? { ...person, stream: connection === 'closed' ? null : person.stream } : person
        )))
      }
    }
    pc.onnegotiationneeded = async () => {
      if (!inCallRef.current) return
      try {
        slot.makingOffer = true
        await pc.setLocalDescription()
        sendRef.current({
          type: 'webrtc_signal',
          to: otherId,
          kind: 'offer',
          sdp: pc.localDescription,
        })
      } catch (err) {
        console.error('Call offer failed', err)
      } finally {
        slot.makingOffer = false
      }
    }
    return slot
  }, [])

  const openTo = useCallback((otherId: string) => {
    if (!otherId || otherId === selfIdRef.current || !inCallRef.current) return
    const slot = ensureSlot(otherId)
    attachLocal(slot.pc)
  }, [attachLocal, ensureSlot])

  const flushIce = useCallback(async (slot: Slot) => {
    const queued = slot.pendingIce.splice(0)
    for (const candidate of queued) {
      try {
        await slot.pc.addIceCandidate(candidate)
      } catch (err) {
        if (!slot.ignoreOffer) console.error(err)
      }
    }
  }, [])

  const onSignal = useCallback(async (data: {
    from_peer?: string
    kind?: string
    sdp?: RTCSessionDescriptionInit
    candidate?: RTCIceCandidateInit
  }) => {
    if (!inCallRef.current) return
    const otherId = data.from_peer
    if (!otherId || otherId === selfIdRef.current) return
    const slot = ensureSlot(otherId)
    const pc = slot.pc
    try {
      if ((data.kind === 'offer' || data.kind === 'answer') && data.sdp) {
        const description = data.sdp
        const collision = description.type === 'offer' && (slot.makingOffer || pc.signalingState !== 'stable')
        const polite = (selfIdRef.current || '') > otherId
        slot.ignoreOffer = !polite && collision
        if (slot.ignoreOffer) return
        if (collision && pc.signalingState !== 'stable') {
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }),
            pc.setRemoteDescription(description),
          ])
        } else {
          await pc.setRemoteDescription(description)
        }
        await flushIce(slot)
        if (description.type === 'offer') {
          await pc.setLocalDescription()
          sendRef.current({
            type: 'webrtc_signal',
            to: otherId,
            kind: 'answer',
            sdp: pc.localDescription,
          })
        }
        return
      }
      if (data.kind === 'ice' && data.candidate) {
        if (!pc.remoteDescription) {
          slot.pendingIce.push(data.candidate)
          return
        }
        await pc.addIceCandidate(data.candidate)
      }
    } catch (err) {
      console.error('Call signal failed', err)
    }
  }, [ensureSlot, flushIce])

  const ingest = useCallback((data: any) => {
    if (data.type === 'call_hello') {
      const servers = iceFromHello(data.ice_servers)
      if (servers.length) iceRef.current = servers
      selfIdRef.current = data.peer_id
      setSelfId(data.peer_id)
      closeAll()
      const next: RoomPerson[] = (data.peers || []).map((peer: any) => ({
        id: peer.id,
        name: peer.name || 'Guest',
        mic: !!peer.mic,
        camera: !!peer.camera,
        inCall: !!peer.in_call,
        stream: null,
        connection: 'new' as const,
      }))
      peopleRef.current = next
      setPeople(next)
      if (inCallRef.current) {
        for (const peer of next) openTo(peer.id)
      }
      announce()
      return
    }
    if (data.type === 'peer_joined') {
      if (!peopleRef.current.some((person) => person.id === data.peer_id)) {
        const next = [...peopleRef.current, {
          id: data.peer_id,
          name: data.name || 'Guest',
          mic: false,
          camera: false,
          inCall: false,
          stream: null,
          connection: 'new' as const,
        }]
        peopleRef.current = next
        setPeople(next)
      }
      if (inCallRef.current) openTo(data.peer_id)
      return
    }
    if (data.type === 'peer_left') {
      closeSlot(data.peer_id)
      const next = peopleRef.current.filter((person) => person.id !== data.peer_id)
      peopleRef.current = next
      setPeople(next)
      return
    }
    if (data.type === 'peer_state') {
      if (!data.in_call) closeSlot(data.peer_id)
      setPeople((prev) => prev.map((person) => (
        person.id === data.peer_id
          ? {
              ...person,
              name: data.name || person.name,
              mic: !!data.mic,
              camera: !!data.camera,
              inCall: !!data.in_call,
              stream: data.in_call ? person.stream : null,
            }
          : person
      )))
      return
    }
    if (data.type === 'webrtc_signal') void onSignal(data)
  }, [announce, closeAll, closeSlot, onSignal, openTo])

  const enableKind = useCallback(async (kind: 'audio' | 'video') => {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      setError(mediaError(kind, null))
      return
    }
    const current = localStreamRef.current || new MediaStream()
    const live = current.getTracks().filter((track) => track.kind === kind && track.readyState === 'live')
    if (live.length > 0) {
      live.forEach((track) => { track.enabled = true })
    } else {
      try {
        const extra = await navigator.mediaDevices.getUserMedia(kind === 'audio' ? { audio: true } : { video: true })
        extra.getTracks().forEach((track) => current.addTrack(track))
      } catch (err) {
        setError(mediaError(kind, err))
        return
      }
    }
    localStreamRef.current = current
    setLocalStream(current)
    if (kind === 'audio') {
      micRef.current = true
      setMicOn(true)
    } else {
      cameraRef.current = true
      setCameraOn(true)
    }
    inCallRef.current = true
    setInCall(true)
    for (const person of peopleRef.current) {
      const slot = ensureSlot(person.id)
      attachLocal(slot.pc)
    }
    announce()
  }, [announce, attachLocal, ensureSlot])

  const muteKind = useCallback((kind: 'audio' | 'video') => {
    localStreamRef.current?.getTracks().forEach((track) => {
      if (track.kind === kind) track.enabled = false
    })
    if (kind === 'audio') {
      micRef.current = false
      setMicOn(false)
    } else {
      cameraRef.current = false
      setCameraOn(false)
    }
    announce()
  }, [announce])

  const toggleMic = useCallback(() => {
    if (inCallRef.current && micRef.current) muteKind('audio')
    else void enableKind('audio')
  }, [enableKind, muteKind])

  const toggleCamera = useCallback(() => {
    if (inCallRef.current && cameraRef.current) muteKind('video')
    else void enableKind('video')
  }, [enableKind, muteKind])

  const leave = useCallback(() => {
    inCallRef.current = false
    micRef.current = false
    cameraRef.current = false
    setInCall(false)
    setMicOn(false)
    setCameraOn(false)
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    setLocalStream(null)
    closeAll()
    setPeople((prev) => {
      const next = prev.map((person) => ({ ...person, stream: null, connection: 'new' as const }))
      peopleRef.current = next
      return next
    })
    announce()
  }, [announce, closeAll])

  useEffect(() => () => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    for (const slot of Array.from(slotsRef.current.values())) slot.pc.close()
    slotsRef.current.clear()
  }, [])

  return {
    people,
    inCall,
    micOn,
    cameraOn,
    localStream,
    error,
    selfId,
    ingest,
    toggleMic,
    toggleCamera,
    leave,
  }
}

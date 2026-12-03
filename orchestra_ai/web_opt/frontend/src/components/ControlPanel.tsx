'use client'

import { useCallback, useEffect, useState } from 'react'
import { apiUrl } from '@/lib/api'

type SeatModel = {
  id: string
  name: string
  role: string
  provider: string
  model_name: string
  max_tokens: number
}

type RoomSeat = {
  id: string
  name: string
  kind: string
  owner: string
}

type Settings = {
  scenario: string
  cast: string[]
  memory_dir: string
  public_url: string
  room_code: string
  ice_servers?: string
  seats: SeatModel[]
}

const SCENARIOS = [
  { id: 'podcast_panel', label: 'Panel' },
  { id: 'blind_panel', label: 'Blind panel' },
  { id: 'chat_1on1', label: '1:1' },
]

const CAST = ['alex', 'pat', 'elena', 'rico', 'leo']

export default function ControlPanel({ onChanged }: { onChanged?: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [facts, setFacts] = useState<string[]>([])
  const [episodes, setEpisodes] = useState<{ topic?: string; summary?: string }[]>([])
  const [transcript, setTranscript] = useState('')
  const [roomSeats, setRoomSeats] = useState<RoomSeat[]>([])
  const [token, setToken] = useState('')
  const [memoryDir, setMemoryDir] = useState('')
  const [publicUrl, setPublicUrl] = useState('')
  const [iceServers, setIceServers] = useState('')
  const [apiDraft, setApiDraft] = useState('')
  const [joinName, setJoinName] = useState('')
  const [joinAgents, setJoinAgents] = useState('')
  const [line, setLine] = useState('')
  const [speakSeat, setSpeakSeat] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const base = apiUrl()
    const [settingsRes, memoryRes, transcriptRes, roomRes] = await Promise.all([
      fetch(`${base}/settings`),
      fetch(`${base}/memory`),
      fetch(`${base}/transcript`),
      fetch(`${base}/rooms/current`),
    ])
    if (settingsRes.ok) {
      const data: Settings = await settingsRes.json()
      setSettings(data)
      setMemoryDir(data.memory_dir || '')
      setPublicUrl(data.public_url || '')
      setIceServers(data.ice_servers || '')
    }
    if (memoryRes.ok) {
      const data = await memoryRes.json()
      setFacts(Array.isArray(data.guest_facts) ? data.guest_facts : [])
      setEpisodes(Array.isArray(data.episodes) ? data.episodes : [])
    }
    if (transcriptRes.ok) {
      const data = await transcriptRes.json()
      setTranscript(data.text || '')
    }
    if (roomRes.ok) {
      const data = await roomRes.json()
      setRoomSeats(Array.isArray(data.seats) ? data.seats : [])
      if (data.host_token) setToken(data.host_token)
      if (data.code) window.localStorage.setItem('orchestra-room', data.code)
    }
    const savedToken = window.localStorage.getItem('orchestra-join-token')
    if (savedToken) setToken(savedToken)
  }, [])

  useEffect(() => {
    setApiDraft(apiUrl())
    setJoinName(window.localStorage.getItem('orchestra-display-name') || '')
    load().catch(() => setError('Conductor is not reachable at this address'))
  }, [load])

  const say = (text: string) => {
    setNotice(text)
    setError(null)
    onChanged?.()
  }

  const saveShow = async (patch: { scenario?: string; cast?: string[] }) => {
    setError(null)
    const res = await fetch(`${apiUrl()}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    if (!res.ok) {
      setError('Could not save the room')
      return
    }
    setSettings(await res.json())
    say('Room saved. Reconnect the stage to use it.')
  }

  const saveSeat = async (id: string, model_name: string, max_tokens: number) => {
    const res = await fetch(`${apiUrl()}/seats/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model_name, max_tokens }),
    })
    if (!res.ok) {
      setError('Could not save that model')
      return
    }
    say(`${id} will use ${model_name}`)
    await load()
  }

  const saveConnection = async () => {
    const res = await fetch(`${apiUrl()}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ public_url: publicUrl, ice_servers: iceServers }),
    })
    if (!res.ok) {
      setError('Could not save the address or relay')
      return
    }
    setSettings(await res.json())
    say('Address and relay saved. Rejoin the call to use the relay.')
  }

  const saveMemory = async () => {
    const res = await fetch(`${apiUrl()}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memory_dir: memoryDir }),
    })
    if (!res.ok) {
      setError('Could not save the memory folder')
      return
    }
    say('Memory folder saved. A markdown note is written beside the room file.')
    await load()
  }

  const wipeMemory = async () => {
    if (!window.confirm('Wipe what this room remembers?')) return
    const res = await fetch(`${apiUrl()}/memory`, { method: 'DELETE' })
    if (!res.ok) {
      setError('Could not wipe memory')
      return
    }
    say('The room forgot.')
    await load()
  }

  const copyTranscript = async () => {
    await navigator.clipboard.writeText(transcript || '')
    say('Transcript copied')
  }

  const saveAddress = () => {
    const next = apiDraft.trim().replace(/\/$/, '')
    if (!next) {
      window.localStorage.removeItem('orchestra-api-url')
    } else {
      window.localStorage.setItem('orchestra-api-url', next)
    }
    window.location.reload()
  }

  const join = async () => {
    if (!settings) return
    const agents = joinAgents.split(',').map((part) => part.trim()).filter(Boolean).map((name) => ({ name }))
    const res = await fetch(`${apiUrl()}/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: settings.room_code,
        display_name: joinName || 'Guest',
        agents,
      }),
    })
    if (!res.ok) {
      setError('Could not join that room')
      return
    }
    const data = await res.json()
    window.localStorage.setItem('orchestra-join-token', data.token)
    window.localStorage.setItem('orchestra-display-name', joinName || 'Guest')
    window.localStorage.setItem('orchestra-room', settings.room_code)
    setToken(data.token)
    say(`Joined as ${joinName || 'Guest'}`)
    await load()
  }

  const offerFloor = async (seatId: string) => {
    if (!settings || !token) {
      setError('Join the room or open Settings on the host machine first')
      return
    }
    const res = await fetch(`${apiUrl()}/rooms/${settings.room_code}/floor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seat_id: seatId, token }),
    })
    if (!res.ok) {
      setError('Could not hand over the floor')
      return
    }
    say('Floor offered')
  }

  const speak = async () => {
    if (!settings || !speakSeat || !line.trim() || !token) {
      setError('Pick a seat and write a line')
      return
    }
    const res = await fetch(`${apiUrl()}/rooms/${settings.room_code}/turns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seat_id: speakSeat, content: line, token }),
    })
    if (!res.ok) {
      setError('That seat did not accept the line')
      return
    }
    setLine('')
    say('Line sent')
    await load()
  }

  if (!settings) {
    return <p className="text-xs text-[var(--theme-text-dim)]">Loading room…</p>
  }

  return (
    <div className="space-y-6">
      {notice && <p className="text-xs text-green-500">{notice}</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--theme-text)]">Room</h3>
        <p className="text-[11px] text-[var(--theme-text-dim)] leading-relaxed">
          Invite code <span className="font-mono text-[var(--theme-text)]">{settings.room_code}</span>.
          Another copy of the app joins with this code and your conductor address.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => saveShow({ scenario: item.id })}
              className={`rounded-md px-2 py-1 text-xs border ${
                settings.scenario === item.id
                  ? 'border-[var(--theme-accent)] text-[var(--theme-text)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text-dim)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CAST.map((id) => {
            const on = settings.cast.length === 0 || settings.cast.includes(id)
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  const current = settings.cast.length === 0 ? [...CAST] : [...settings.cast]
                  const next = current.includes(id) ? current.filter((seat) => seat !== id) : [...current, id]
                  saveShow({ cast: next })
                }}
                className={`rounded-md px-2 py-1 text-xs border font-mono ${
                  on
                    ? 'border-[var(--theme-accent)] text-[var(--theme-text)]'
                    : 'border-[var(--theme-border)] text-[var(--theme-text-dim)]'
                }`}
              >
                {id}
              </button>
            )
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--theme-text)]">Models</h3>
        <p className="text-[11px] text-[var(--theme-text-dim)]">
          The model id and how long a reply may run, in tokens. A local model still uses Custom providers below for its address.
        </p>
        {settings.seats.map((seat) => (
          <SeatRow key={seat.id} seat={seat} onSave={saveSeat} />
        ))}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--theme-text)]">Memory</h3>
        <p className="text-[11px] text-[var(--theme-text-dim)] leading-relaxed">
          Point this at a folder, including an Obsidian vault. The app keeps its JSON file and writes a markdown note beside it.
        </p>
        <input
          value={memoryDir}
          onChange={(event) => setMemoryDir(event.target.value)}
          className="theme-input w-full font-mono text-xs"
          placeholder="/Users/you/vault/Orchestra"
        />
        <div className="flex gap-2">
          <button type="button" onClick={saveMemory} className="btn-secondary flex-1 py-2 text-xs">
            Save folder
          </button>
          <button type="button" onClick={wipeMemory} className="btn-secondary flex-1 py-2 text-xs">
            Wipe memory
          </button>
        </div>
        <div className="theme-card p-3 space-y-2">
          <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">Facts</p>
          {facts.length === 0 && <p className="text-xs text-[var(--theme-text-dim)]">Nothing remembered yet.</p>}
          {facts.map((fact) => (
            <p key={fact} className="text-xs text-[var(--theme-text)]">{fact}</p>
          ))}
          <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)] pt-2">Episodes</p>
          {episodes.length === 0 && <p className="text-xs text-[var(--theme-text-dim)]">No past episodes.</p>}
          {episodes.map((episode, index) => (
            <p key={`${episode.topic}-${index}`} className="text-xs text-[var(--theme-text)]">
              {episode.topic || 'Untitled'}
              {episode.summary ? ` — ${episode.summary}` : ''}
            </p>
          ))}
        </div>
        <button type="button" onClick={copyTranscript} className="btn-secondary w-full py-2 text-xs">
          Copy transcript
        </button>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--theme-text)]">Connection</h3>
        <p className="text-[11px] text-[var(--theme-text-dim)] leading-relaxed">
          Leave the address empty to use this computer. To sit in someone else’s show, put their conductor address here and reload, then join with your name and the agents you are bringing.
          The command <span className="font-mono">orchestra</span> and <span className="font-mono">orchestra mcp</span> call this same conductor.
        </p>
        <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
          This page talks to
        </label>
        <input
          value={apiDraft}
          onChange={(event) => setApiDraft(event.target.value)}
          className="theme-input w-full font-mono text-xs"
          placeholder="http://127.0.0.1:8000"
        />
        <button type="button" onClick={saveAddress} className="btn-secondary w-full py-2 text-xs">
          Use this address and reload
        </button>
        <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
          Address other people use
        </label>
        <input
          value={publicUrl}
          onChange={(event) => setPublicUrl(event.target.value)}
          className="theme-input w-full font-mono text-xs"
          placeholder="http://192.168.1.20:8000"
        />
        <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--theme-text-dim)]">
          Call relay
        </label>
        <p className="text-[11px] text-[var(--theme-text-dim)] leading-relaxed">
          Leave this blank and the call uses public introductions. When a network blocks those, put your own address here, one per line. A turn line can include a username and password. Everyone in the room picks this up.
        </p>
        <textarea
          value={iceServers}
          onChange={(event) => setIceServers(event.target.value)}
          className="theme-input w-full font-mono text-xs min-h-[4.5rem]"
          placeholder={'stun:stun.example.com:3478\nturn:turn.example.com:3478 username password'}
          spellCheck={false}
        />
        <button type="button" onClick={saveConnection} className="btn-secondary w-full py-2 text-xs">
          Save address and relay
        </button>
        <input
          value={joinName}
          onChange={(event) => setJoinName(event.target.value)}
          className="theme-input w-full text-xs"
          placeholder="Your name"
        />
        <input
          value={joinAgents}
          onChange={(event) => setJoinAgents(event.target.value)}
          className="theme-input w-full text-xs"
          placeholder="Agents you are bringing, comma-separated"
        />
        <button type="button" onClick={join} className="btn-primary w-full py-2 text-xs">
          Join this room
        </button>
        {roomSeats.length > 0 && (
          <div className="space-y-2">
            {roomSeats.map((seat) => (
              <div key={seat.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--theme-text)]">{seat.name} <span className="text-[var(--theme-text-dim)]">{seat.kind}</span></span>
                <button type="button" className="btn-secondary px-2 py-1" onClick={() => offerFloor(seat.id)}>
                  Give floor
                </button>
              </div>
            ))}
            <select
              value={speakSeat}
              onChange={(event) => setSpeakSeat(event.target.value)}
              className="theme-input w-full text-xs"
            >
              <option value="">Speak as…</option>
              {roomSeats.map((seat) => (
                <option key={seat.id} value={seat.id}>{seat.name}</option>
              ))}
            </select>
            <textarea
              value={line}
              onChange={(event) => setLine(event.target.value)}
              rows={2}
              className="theme-input w-full text-xs resize-none"
              placeholder="A line for that seat"
            />
            <button type="button" onClick={speak} className="btn-secondary w-full py-2 text-xs">
              Send line
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function SeatRow({
  seat,
  onSave,
}: {
  seat: SeatModel
  onSave: (id: string, model: string, maxTokens: number) => void
}) {
  const [model, setModel] = useState(seat.model_name)
  const [tokens, setTokens] = useState(String(seat.max_tokens))
  return (
    <div className="theme-card p-3 space-y-2">
      <p className="text-xs text-[var(--theme-text)]">
        {seat.name} <span className="text-[var(--theme-text-dim)]">{seat.role} · {seat.provider}</span>
      </p>
      <div className="flex gap-2">
        <input
          value={model}
          onChange={(event) => setModel(event.target.value)}
          className="theme-input flex-1 font-mono text-xs min-w-0"
        />
        <input
          value={tokens}
          onChange={(event) => setTokens(event.target.value)}
          className="theme-input w-20 font-mono text-xs"
          inputMode="numeric"
        />
      </div>
      <button
        type="button"
        className="btn-secondary w-full py-1.5 text-xs"
        onClick={() => onSave(seat.id, model.trim(), Number(tokens) || seat.max_tokens)}
      >
        Save {seat.name}
      </button>
    </div>
  )
}

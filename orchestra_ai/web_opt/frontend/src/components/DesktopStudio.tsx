'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlignLeft,
  ArrowUp,
  BookOpen,
  History,
  PanelLeft,
  PanelsTopLeft,
  Plus,
  Radio,
  Settings,
  Users,
  Waves,
  Download,
  Pause,
  Play,
} from 'lucide-react'
import { useWebSocket } from '@/hooks/useWebSocket'
import { resolveAgentAvatar } from '@/lib/agentAvatar'
import { apiUrl } from '@/lib/api'
import SettingsModal, { AgentInfo } from './SettingsModal'
import './studio.css'

type View = 'stage' | 'transcript' | 'cast' | 'memory' | 'archive'
type Seat = { id: string; name: string; role: string; provider: string; model_name: string }
type Room = { room_code: string; scenario: string; cast: string[]; seats: Seat[] }
type Episode = { id: string; title: string; created_at: string; message_count: number }
type Memory = { guest_facts: string[]; episodes: { topic: string; summary: string }[] }
type Line = { agent_id?: string; agent_name?: string; content: string; streaming?: boolean }
type Archive = Episode & { messages: Line[] }
const providers: Record<string, string> = {
  xai: 'xAI',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(apiUrl() + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Could not complete this action. Please try again.')
  return response.json()
}

function Transcript({ lines }: { lines: Line[] }) {
  return (
    <>
      {lines.map((line, index) => (
        <div className="line" key={index}>
          {line.agent_id && <img alt="" src={resolveAgentAvatar(line.agent_id)} />}
          <div>
            <b>{line.agent_name || 'You'}</b>
            <span>{line.content || 'Thinking…'}</span>
          </div>
        </div>
      ))}
    </>
  )
}

function exportTranscript(lines: Line[]) {
  const text = lines.map((l) => (l.agent_name || 'You') + ': ' + l.content).join('\n\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.download = 'Orchestra transcript.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export default function DesktopStudio() {
  const [room, setRoom] = useState<Room>()
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [view, setView] = useState<View>('stage')
  const [folded, fold] = useState(false)
  const [settings, open] = useState(false)
  const [lines, setLines] = useState<Line[]>([])
  const [input, setInput] = useState('')
  const [focus, setFocus] = useState('')
  const [speaker, setSpeaker] = useState('')
  const [history, setHistory] = useState<Episode[]>([])
  const [archive, setArchive] = useState<Archive>()
  const [memory, setMemory] = useState<Memory>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [update, setUpdate] = useState('')
  const [paused, pause] = useState<Line[] | null>(null)
  const [notice, setNotice] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const fail = (e: Error) => setError(e.message)
  const reloadHistory = () => request<Episode[]>('/chats').then(setHistory).catch(fail)

  async function refresh() {
    const [settings, people] = await Promise.all([
      request<Room>('/settings'),
      request<AgentInfo[]>('/agents'),
    ])
    setAgents(people)
    setRoom(settings)
  }

  useEffect(() => {
    refresh().catch(fail)
    reloadHistory()
    request<{ update_available: boolean; dismissed: boolean; release_url: string }>('/updates/status')
      .then((u) => {
        if (u.update_available && !u.dismissed) setUpdate(u.release_url)
      })
      .catch(() => {})
  }, [])

  function event(data: any) {
    const id = data.agent_id
    switch (data.type) {
      case 'agent_start':
        setSpeaker(id)
        setLines((old) => [
          ...old,
          { agent_id: id, agent_name: data.agent_name, content: '', streaming: true },
        ])
        break
      case 'content_chunk':
      case 'agent_done':
        if (data.type === 'content_chunk') setSpeaker(id)
        setLines((old) =>
          old.map((l) =>
            l.streaming && l.agent_id === id
              ? {
                  ...l,
                  content:
                    data.type === 'agent_done' ? data.full_content || l.content : l.content + data.chunk,
                  streaming: data.type !== 'agent_done',
                }
              : l,
          ),
        )
        break
      case 'done':
        reloadHistory()
        break
      case 'agent_removed':
        setError((data.agent_name || 'A speaker') + ' left the panel. Check the provider settings.')
        break
      case 'agent_error':
      case 'error':
        if (!data.message?.startsWith('No usable speakers')) setError(data.message)
        setLines((old) => old.filter((l) => !l.streaming || l.agent_id !== id))
        break
    }
  }

  const socket = useWebSocket({
    room: room?.room_code,
    roomReady: !!room,
    scenario: room?.scenario,
    cast: room?.cast,
    onMessage: event,
  })
  const live = view === 'stage' || view === 'transcript'
  const locked = busy || socket.isProcessing
  const available = agents.filter((a) => a.available)
  const ready = socket.isConnected && socket.cast.length > 0
  const shown = view === 'stage' && paused ? paused : lines
  const transcript = view === 'archive' ? archive?.messages || [] : shown
  const people = socket.cast.length
    ? socket.cast.map((c) => ({
        id: c.agent_id,
        name: c.name,
        role: c.role,
        provider: c.provider,
        avatar_url: c.avatar_url,
      }))
    : agents.map((a) => ({
        ...a,
        provider: providers[room?.seats.find((s) => s.id === a.id)?.provider || ''],
      }))
  const current = focus || (paused ? paused[paused.length - 1]?.agent_id : speaker)
  const selected = people.find((a) => a.id === current || a.name.toLowerCase() === current)
  const quote = [...shown]
    .reverse()
    .find((l) => l.agent_id && (l.agent_id === current || l.agent_name === selected?.name))
  const title =
    view === 'cast'
      ? 'Cast & models'
      : view === 'memory'
        ? 'Room memory'
        : view === 'archive'
          ? archive?.title
          : lines[0]?.content.slice(0, 150) || 'What should the panel discuss?'

  useEffect(() => {
    if (view === 'memory') request<Memory>('/memory').then(setMemory).catch(fail)
    if (body.current) body.current.scrollTop = 0
  }, [view])
  useEffect(() => {
    if (view === 'transcript' && body.current) body.current.scrollTop = body.current.scrollHeight
  }, [lines, paused, view])

  async function change(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (e) {
      fail(e as Error)
    } finally {
      setBusy(false)
    }
  }

  function newEpisode() {
    if (locked || !room) return
    void change(async () => {
      const current = await request<{ session_id: string }>('/rooms/current')
      await request('/reset?session_id=' + current.session_id, 'POST')
      setLines([])
      pause(null)
      setInput('')
      setSpeaker('')
      setFocus('')
      setView('stage')
      socket.reconnect()
      await reloadHistory()
      field.current?.focus()
    })
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && settings) closeSettings()
      if (!(e.metaKey || e.ctrlKey) || settings) return
      if (e.key === 'n') {
        e.preventDefault()
        newEpisode()
      }
      if (e.key === ',' && !locked) {
        e.preventDefault()
        open(true)
      }
      if (e.key === '1' || e.key === '2') {
        e.preventDefault()
        setView(e.key === '1' ? 'stage' : 'transcript')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function closeSettings() {
    open(false)
    void change(async () => {
      await refresh()
      socket.reconnect()
    })
  }
  function saveShow(patch: Partial<Room>) {
    void change(async () => {
      setRoom(await request<Room>('/settings', 'PUT', patch))
      setSpeaker('')
      setFocus('')
      pause(null)
    })
  }
  function send() {
    const content = input.trim()
    if (!ready || !content || locked) return
    setError('')
    setInput('')
    setFocus('')
    setSpeaker('')
    pause(null)
    setLines((old) => [...old, { content }])
    socket.sendMessage(content)
  }

  return (
    <>
      <div id="orchdesk">
        <div className={'shell' + (folded ? ' fold' : '')}>
          <aside>
            <div className="brand row">
              <Waves /> Orchestra
            </div>
            <button className="new" disabled={locked || !room} onClick={newEpisode}>
              <Plus />
              New episode
            </button>
            <div className="label">Studio</div>
            <button className={live ? 'chosen' : ''} onClick={() => setView('stage')}>
              <Radio />
              Live room
            </button>
            <button className={view === 'cast' ? 'chosen' : ''} onClick={() => setView('cast')}>
              <Users />
              Cast &amp; models
            </button>
            <button className={view === 'memory' ? 'chosen' : ''} onClick={() => setView('memory')}>
              <BookOpen />
              Memory
            </button>
            <div className="label">Recent episodes</div>
            <div className="history">
              {!history.length && <div className="saved">No episodes yet</div>}
              {history.map((h) => (
                <button
                  key={h.id}
                  title={h.title}
                  className={view === 'archive' && archive?.id === h.id ? 'chosen' : ''}
                  onClick={() =>
                    change(async () => {
                      setArchive(await request<Archive>('/chats/' + h.id))
                      setView('archive')
                    })
                  }
                >
                  <History />
                  <span>{h.title}</span>
                </button>
              ))}
            </div>
            <div className="stretch" />
            {update && (
              <a className="saved" href={update} target="_blank" rel="noreferrer">
                Download update ↗
              </a>
            )}
            <button disabled={locked} onClick={() => open(true)}>
              <Settings />
              Settings
            </button>
            <div className="saved row">
              <span className={'dot ' + (socket.isConnected ? '' : 'offline')} />
              {socket.isConnected ? 'Connected locally' : 'Connecting…'}
            </div>
          </aside>
          <main>
            <header>
              <button className="icon" aria-label="Toggle sidebar" onClick={() => fold(!folded)}>
                <PanelLeft />
              </button>
              <div className="tabs">
                <button aria-pressed={view === 'stage'} onClick={() => setView('stage')}>
                  <PanelsTopLeft />
                  Stage
                </button>
                <button aria-pressed={view === 'transcript'} onClick={() => setView('transcript')}>
                  <AlignLeft />
                  Transcript
                </button>
              </div>
              <button
                style={{ justifySelf: 'end' }}
                className="icon"
                aria-label="Provider settings"
                disabled={locked}
                onClick={() => open(true)}
              >
                <Settings />
              </button>
            </header>
            <div className="body" ref={body}>
              {live && (
                <div className="row spread">
                  <div className="row meta">
                    <span className={'live row ' + (socket.isProcessing ? '' : 'idle')}>
                      <span className="dot" />
                      {paused ? 'PAUSED' : socket.isProcessing ? 'ON AIR' : ready ? 'READY' : 'STANDBY'}
                    </span>
                    <span className="sep" />
                    {room?.scenario === 'blind_panel'
                      ? 'Blind panel'
                      : room?.scenario === 'chat_1on1'
                        ? 'One on one'
                        : 'Panel discussion'}
                    {socket.currentPhase && ' · ' + socket.currentPhase}
                  </div>
                  {view === 'stage' && (socket.isProcessing || paused) && (
                    <button
                      className="pause"
                      title="Pause only the display. Generation continues."
                      onClick={() => pause(paused ? null : lines)}
                    >
                      {paused ? (
                        <>
                          <Play />
                          Resume
                        </>
                      ) : (
                        <>
                          <Pause />
                          Pause captions
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
              <h1 className="title">{title}</h1>
              {error && (
                <div className="error" role="alert">
                  {error} <button onClick={() => change(refresh)}>Retry connection</button>
                </div>
              )}
              {view === 'stage' && (
                <>
                  <div
                    className="faces"
                    style={{
                      gridTemplateColumns: 'repeat(' + Math.max(1, people.length) + ', minmax(0, 225px))',
                    }}
                  >
                    {people.map((a) => (
                      <button
                        key={a.id}
                        className="face"
                        aria-pressed={selected?.id === a.id}
                        onClick={() => setFocus(focus === a.id ? '' : a.id)}
                      >
                        <img alt="" src={resolveAgentAvatar(a.id, a.avatar_url)} />
                        <span className="name">
                          {a.name}
                          <small>
                            {room?.scenario === 'blind_panel' && !socket.reveal
                              ? a.role
                              : a.provider || a.role}
                          </small>
                        </span>
                        <span className="signal">
                          <Waves />
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="quote">
                    {!ready && room ? (
                      <>
                        <div className="says">
                          {available.length ? 'Check your selected speakers' : 'Connect your first speaker'}
                        </div>
                        <p className="prompt">
                          {available.length
                            ? 'Select an available cast member for this format.'
                            : 'Add a provider key, sign in with a subscription, or connect a local model.'}
                        </p>
                        <button
                          className="action"
                          onClick={() => (available.length ? setView('cast') : open(true))}
                        >
                          {available.length ? 'Edit cast' : 'Set up providers'}
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="row who">
                          <Waves />
                          {selected
                            ? selected.name + ' · ' + selected.role
                            : socket.isProcessing
                              ? 'Waiting for the panel…'
                              : 'Your floor'}
                        </div>
                        <div className="says">
                          {quote?.content ||
                            (selected
                              ? quote?.streaming
                                ? 'Thinking…'
                                : 'No comments yet.'
                              : 'Ask a question to bring the panel in.')}
                        </div>
                        {focus && (
                          <button className="follow" onClick={() => setFocus('')}>
                            Follow active speaker
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
              {(view === 'archive' || view === 'transcript') && (
                <>
                  {transcript.length ? (
                    <button className="pause" onClick={() => exportTranscript(transcript)}>
                      <Download />
                      Export transcript
                    </button>
                  ) : (
                    <p className="muted">Your conversation will appear here.</p>
                  )}
                  <Transcript lines={transcript} />
                </>
              )}
              {view === 'memory' && memory && (
                <>
                  {!memory.guest_facts.length && !memory.episodes.length && (
                    <p className="muted">
                      When the panel remembers a conversation, its summary will appear here.
                    </p>
                  )}
                  {memory.guest_facts.map((f) => (
                    <p className="line" key={f}>
                      {f}
                    </p>
                  ))}
                  {memory.episodes
                    .slice()
                    .reverse()
                    .map((e, i) => (
                      <div key={i} className="pref">
                        <b>{e.topic}</b>
                        <p>{e.summary}</p>
                      </div>
                    ))}
                  {!!(memory.guest_facts.length || memory.episodes.length) && (
                    <button
                      className="pause"
                      disabled={locked}
                      onClick={() => {
                        if (
                          confirm('Forget all room memory and persona tuning? Saved transcripts will remain.')
                        )
                          void change(async () => {
                            await request('/memory', 'DELETE')
                            setMemory(await request<Memory>('/memory'))
                          })
                      }}
                    >
                      Clear room memory
                    </button>
                  )}
                </>
              )}
              {view === 'cast' && room && (
                <>
                  <div className="row spread">
                    <select
                      aria-label="Discussion format"
                      value={room.scenario}
                      disabled={locked}
                      onChange={(e) => saveShow({ scenario: e.target.value, cast: [] })}
                    >
                      <option value="podcast_panel">Panel discussion</option>
                      <option value="blind_panel">Blind panel</option>
                      <option value="chat_1on1">One on one · Elena</option>
                    </select>
                    <button className="action" disabled={locked} onClick={() => open(true)}>
                      Provider settings
                    </button>
                  </div>
                  {room.seats.map((s) => {
                    const a = agents.find((x) => x.id === s.id)
                    const solo = room.scenario === 'chat_1on1'
                    const chosen = room.cast.length ? room.cast : available.map((x) => x.id)
                    const checked = !!a?.available && (solo ? s.id === 'elena' : chosen.includes(s.id))
                    return (
                      <form
                        className="row pref"
                        key={s.id}
                        onSubmit={(e) => {
                          e.preventDefault()
                          const model = String(new FormData(e.currentTarget).get('model')).trim()
                          void change(async () => {
                            await request('/seats/' + s.id, 'PUT', { model_name: model })
                            await refresh()
                            socket.reconnect()
                            setNotice(s.name + ' updated')
                          })
                        }}
                      >
                        <input
                          type="checkbox"
                          aria-label={'Include ' + s.name}
                          checked={checked}
                          disabled={
                            locked ||
                            solo ||
                            !a?.available ||
                            (checked &&
                              chosen.filter((id) => available.some((x) => x.id === id)).length === 1)
                          }
                          onChange={() =>
                            saveShow({
                              cast: checked ? chosen.filter((id) => id !== s.id) : [...chosen, s.id],
                            })
                          }
                        />
                        <img alt="" src={resolveAgentAvatar(s.id, a?.avatar_url)} />
                        <div className="stretch">
                          {a?.name || s.name}
                          <small>
                            {s.role} ·{' '}
                            {a?.available
                              ? a.custom_provider
                                ? 'Custom'
                                : a.oauth_provider || providers[s.provider]
                              : 'Disconnected'}
                          </small>
                        </div>
                        <input
                          type="text"
                          aria-label={s.name + ' model'}
                          name="model"
                          required
                          maxLength={80}
                          defaultValue={s.model_name}
                        />
                        <button disabled={locked} className="pause">
                          Save
                        </button>
                      </form>
                    )
                  })}
                  <p className="muted">
                    {notice || 'Changing the format, cast or model resets the panel’s working context.'}
                  </p>
                </>
              )}
            </div>
            {live && (
              <form
                className="composer"
                onSubmit={(e) => {
                  e.preventDefault()
                  send()
                }}
              >
                <input
                  ref={field}
                  aria-label="Message"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={lines.length ? 'Ask the panel a follow-up…' : 'Ask the panel anything…'}
                />
                <button className="send" aria-label="Send" disabled={!ready || locked || !input.trim()}>
                  <ArrowUp />
                </button>
              </form>
            )}
          </main>
        </div>
      </div>
      <SettingsModal isOpen={settings} onClose={closeSettings} />
    </>
  )
}

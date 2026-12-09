'use client'

import { useEffect, useRef, useState } from 'react'
import { apiUrl } from '@/lib/api'

type RuntimeStatus = {
  phase: 'idle' | 'downloading' | 'loading' | 'ready' | 'error'
  model: string | null
  error: string | null
  agents: string[]
}

type FileEntry = { path: string; name: string }
type Directory = { path: string; parent: string | null; folders: FileEntry[]; models: FileEntry[] }
type Agent = { id: string; name: string }

async function localRequest<T>(path: string, request?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl()}/local-model${path}`, request)
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Could not update the local model.')
  }
  return response.json()
}

export default function LocalModelSettings({ agents, onChanged }: { agents: Agent[]; onChanged: () => void }) {
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null)
  const [path, setPath] = useState('')
  const [directory, setDirectory] = useState<Directory | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onChangedRef = useRef(onChanged)
  onChangedRef.current = onChanged

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    let previousPhase: RuntimeStatus['phase'] | undefined
    const refresh = async () => {
      try {
        const status = await localRequest<RuntimeStatus>('')
        if (cancelled) return
        setRuntime(status)
        if (previousPhase === 'ready' && status.phase !== 'ready') onChangedRef.current()
        previousPhase = status.phase
        timer = setTimeout(refresh, status.phase === 'ready' ? 4000 : 800)
      } catch (failure) {
        if (!cancelled) setError((failure as Error).message)
      }
    }
    void refresh()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  const browse = async (folder?: string) => {
    setError('')
    try {
      const query = folder ? `?directory=${encodeURIComponent(folder)}` : ''
      setDirectory(await localRequest<Directory>(`/files${query}`))
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  const update = async (resource: string, method: string, payload?: { path: string } | { agents: string[] }) => {
    setBusy(true)
    setError('')
    try {
      setRuntime(await localRequest<RuntimeStatus>(resource, {
        method,
        ...(payload && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      }))
      onChanged()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const phase = runtime?.phase
  const working = phase === 'downloading' || phase === 'loading'
  const assigned = runtime?.agents ?? []

  return (
    <section id="local-model-settings" className="space-y-3 border-t border-[var(--theme-border)] pt-4">
      <h3 className="text-sm font-semibold">Local model</h3>
      <p className="text-xs text-[var(--theme-text-dim)]">
        Choose a GGUF file from this computer. On first use, Orchestra downloads its llama.cpp runtime. Inference runs on your CPU.
      </p>
      {phase !== 'ready' && !working && (
        <>
          <label className="block text-xs">
            GGUF file
            <input className="theme-input mt-1 w-full" value={path} onChange={event => setPath(event.target.value)} placeholder="Path to a .gguf file" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary px-3 py-2 text-xs" onClick={() => directory ? setDirectory(null) : void browse()}>
              {directory ? 'Close file browser' : 'Browse files'}
            </button>
            <button type="button" className="btn-primary px-3 py-2 text-xs" disabled={busy || !path.trim()} onClick={() => {
              setDirectory(null)
              void update('', 'POST', { path: path.trim() })
            }}>
              Load local model
            </button>
          </div>
          {directory && (
            <div className="theme-card space-y-2 p-3">
              <p className="break-all text-xs">{directory.path}</p>
              {directory.parent && <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => void browse(directory.parent!)}>Up a folder</button>}
              <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">
                {directory.folders.map(item => (
                  <li key={item.path}><button type="button" className="w-full break-all p-1 text-left hover:underline" onClick={() => void browse(item.path)}>{item.name}/</button></li>
                ))}
                {directory.models.map(item => (
                  <li key={item.path}><button type="button" className="w-full break-all p-1 text-left hover:underline" onClick={() => { setPath(item.path); setDirectory(null) }}>{item.name}</button></li>
                ))}
              </ul>
              {directory.models.length === 0 && <p className="text-xs text-[var(--theme-text-dim)]">No GGUF files in this folder.</p>}
            </div>
          )}
        </>
      )}
      {working && <p role="status" className="text-xs">{phase === 'downloading' ? 'Preparing llama.cpp…' : 'Loading model…'}</p>}
      {runtime?.phase === 'ready' && (
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="break-all text-xs font-semibold">{runtime.model} is ready</legend>
          <p className="text-xs text-[var(--theme-text-dim)]">Choose which agents use this model.</p>
          <div className="flex flex-wrap gap-3">
            {agents.map(agent => (
              <label key={agent.id} className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={assigned.includes(agent.id)} onChange={event => void update('/agents', 'PUT', {
                  agents: event.target.checked ? [...assigned, agent.id] : assigned.filter(id => id !== agent.id),
                })} />
                {agent.name}
              </label>
            ))}
          </div>
          <button type="button" className="btn-secondary px-3 py-2 text-xs" disabled={agents.length === 0} onClick={() => void update('/agents', 'PUT', {
            agents: assigned.length === agents.length ? [] : agents.map(agent => agent.id),
          })}>
            {agents.length > 0 && assigned.length === agents.length ? 'Unassign all' : 'Assign all agents'}
          </button>
        </fieldset>
      )}
      {(working || phase === 'ready') && (
        <button type="button" className="btn-secondary px-3 py-2 text-xs" disabled={busy} onClick={() => void update('', 'DELETE')}>
          {working ? 'Cancel loading' : 'Unload model'}
        </button>
      )}
      {(error || runtime?.error) && <p role="alert" className="text-xs text-red-400">{error || runtime?.error}</p>}
    </section>
  )
}

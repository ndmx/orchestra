'use client'

import { useEffect, useState } from 'react'
import { apiUrl } from '@/lib/api'

export const controls = {
  view: 'Show / Transcript', look: 'Theme', scenario: 'Scenario', cast: 'Cast and models',
  replies: 'Reply mode', images: 'Stage images', record: 'Recording', voices: 'Agent voices', mic: 'Live Mic',
}
export type WorkspaceControl = keyof typeof controls
export type Workspace = { order: WorkspaceControl[]; hidden: WorkspaceControl[] }
const defaults: Workspace = { order: Object.keys(controls) as WorkspaceControl[], hidden: [] }

async function request(path = '', method = 'GET', body?: unknown): Promise<Workspace> {
  const response = await fetch(`${apiUrl()}/workspace${path}`, {
    method, cache: 'no-store',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new Error(typeof result?.detail === 'string' ? result.detail : 'Could not update the workspace.')
  }
  return response.json()
}

export function useWorkspace() {
  const [layout, setLayout] = useState(defaults)
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let alive = true
    const refresh = () => {
      if (document.querySelector('[data-workspace-editor]')) return
      void request().then(value => {
        if (alive) {
          setLayout(value)
          setAvailable(true)
        }
      }).catch(() => {})
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      alive = false
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return { layout, setLayout, available }
}

export default function WorkspaceEditor({ layout, onApply }: {
  layout: Workspace
  onApply: (layout: Workspace) => void
}) {
  const [draft, setDraft] = useState<Workspace | null>(null)
  const [previous, setPrevious] = useState<Workspace | null>(null)
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await action()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function move(index: number, offset: number) {
    if (!draft) return
    const order = [...draft.order]
    const target = index + offset
    const control = order[index]
    order[index] = order[target]
    order[target] = control
    setDraft({ ...draft, order })
  }

  return (
    <div className="relative">
      <button className="btn-secondary px-3 py-1.5 text-xs" type="button" aria-expanded={!!draft} disabled={busy}
        onClick={() => { setError(''); setStatus(''); setDraft(draft ? null : layout) }}>
        Customize my workspace
      </button>
      {draft && (
        <section data-workspace-editor aria-label="Workspace editor"
          className="theme-panel absolute right-0 z-50 mt-2 max-h-[70vh] w-80 max-w-[88vw] space-y-3 overflow-y-auto border p-3 text-xs shadow-xl">
          <label className="block">
            Describe a toolbar change
            <input className="theme-input mt-1 w-full px-2 py-1" value={instruction} maxLength={1000} disabled={busy}
              onChange={event => setInstruction(event.target.value)} placeholder="Move Recording next to Live Mic" />
          </label>
          <button className="btn-secondary px-2 py-1" type="button" disabled={busy || !instruction.trim()}
            onClick={() => void perform(async () => {
              const proposed = await request('/propose', 'POST', { instruction: instruction.trim(), workspace: draft })
              setDraft(proposed)
              setStatus(JSON.stringify(proposed) === JSON.stringify(draft)
                ? 'No toolbar changes proposed.' : 'Review the proposed order and visibility below.')
            })}>Preview with AI</button>
          <ol className="space-y-1" aria-label="Toolbar order preview">
            {draft.order.map((id, index) => (
              <li key={id} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={!draft.hidden.includes(id)} disabled={busy || id === 'record'}
                    onChange={event => setDraft({
                      ...draft,
                      hidden: event.target.checked ? draft.hidden.filter(control => control !== id) : [...draft.hidden, id],
                    })} />
                  {controls[id]}
                </label>
                <div className="flex gap-1">
                  <button type="button" className="btn-secondary px-2" aria-label={`Move ${controls[id]} earlier`}
                    disabled={busy || index === 0} onClick={() => move(index, -1)}>↑</button>
                  <button type="button" className="btn-secondary px-2" aria-label={`Move ${controls[id]} later`}
                    disabled={busy || index === draft.order.length - 1} onClick={() => move(index, 1)}>↓</button>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary px-2 py-1" disabled={busy}
              onClick={() => void perform(async () => {
                const saved = await request('', 'PUT', draft)
                setPrevious(layout)
                onApply(saved)
                setDraft(saved)
                setStatus('Workspace saved.')
              })}>Apply layout</button>
            <button type="button" className="btn-secondary px-2 py-1" disabled={busy || !previous}
              onClick={() => previous && void perform(async () => {
                const restored = await request('', 'PUT', previous)
                onApply(restored)
                setDraft(restored)
                setPrevious(null)
                setStatus('Previous layout restored.')
              })}>Undo apply</button>
            <button type="button" className="btn-secondary px-2 py-1" disabled={busy}
              onClick={() => setDraft(defaults)}>Preview default</button>
          </div>
          {status && <p role="status">{status}</p>}
          {error && <p role="alert" className="text-red-400">{error}</p>}
        </section>
      )}
    </div>
  )
}

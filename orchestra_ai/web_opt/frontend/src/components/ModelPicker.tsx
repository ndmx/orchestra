'use client'

import { useEffect, useState } from 'react'
import { apiUrl } from '@/lib/api'

type SeatModel = {
  id: string
  name: string
  provider: string
  model_name: string
  default_model: string
  subscription?: string | null
  managed_local?: boolean
}

const suggestedModels: Record<string, string[]> = {
  openai: ['gpt-5.4', 'gpt-5.4-mini'],
  anthropic: ['claude-sonnet-4-6', 'claude-haiku-4-5'],
  google: ['gemini-3.5-flash'],
  xai: ['grok-4.5'],
}

export default function ModelPicker({ onChanged }: { onChanged: () => void }) {
  const [seats, setSeats] = useState<SeatModel[]>([])
  const [selected, setSelected] = useState('')
  const [value, setValue] = useState('')
  const [custom, setCustom] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const seat = seats.find(item => item.id === selected) ?? seats[0]

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiUrl()}/settings`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load agent models.')
        const settings = await response.json()
        setSeats(settings.seats)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load agent models.')
      })
    return () => controller.abort()
  }, [])

  const chooseAgent = (id: string) => {
    setSelected(id)
    setValue('')
    setCustom(false)
    setNotice('')
    setError('')
  }

  const saveModel = async (model: string | null) => {
    if (!seat) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const response = await fetch(`${apiUrl()}/seats/${seat.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(model === null ? { reset_model: true } : { model_name: model }),
      })
      if (!response.ok) throw new Error('Could not save the model.')
      const modelName = model ?? seat.default_model
      setSeats(previous => previous.map(item => item.id === seat.id ? { ...item, model_name: modelName } : item))
      setCustom(false)
      setValue('')
      setNotice(`${seat.name} now uses ${modelName}.`)
      onChanged()
    } catch {
      setError('Could not save the model. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-2 border-t border-[var(--theme-border)] pt-3">
      <h3 className="text-sm font-semibold">Agent model</h3>
      {seat && (
        <>
          <label className="block text-xs">
            Agent
            <select className="theme-input mt-1 w-full" value={seat.id} disabled={busy} onChange={event => chooseAgent(event.target.value)}>
              {seats.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <p className="break-all text-xs text-[var(--theme-text-dim)]">
            {seat.provider}{seat.subscription ? ' subscription' : ''} · {seat.model_name}
          </p>
          <label className="block text-xs">
            Model
            <select
              className="theme-input mt-1 w-full"
              value={custom ? 'custom' : seat.model_name === seat.default_model ? 'default' : 'current'}
              disabled={busy || seat.managed_local}
              onChange={event => {
                const option = event.target.value
                setCustom(option === 'custom')
                setValue(option === 'custom' ? seat.model_name : '')
                if (option === 'default') void saveModel(null)
                if (option.startsWith('model:')) void saveModel(option.slice(6))
              }}
            >
              <option value="default">Provider default · {seat.default_model}</option>
              {seat.model_name !== seat.default_model && <option value="current">Current · {seat.model_name}</option>}
              {!seat.subscription && (suggestedModels[seat.provider] ?? [])
                .filter(model => model !== seat.default_model && model !== seat.model_name)
                .map(model => <option key={model} value={`model:${model}`}>{model}</option>)}
              <option value="custom">Enter a model ID…</option>
            </select>
          </label>
          {seat.managed_local && <p className="text-xs">Change this model under API Settings → Local model.</p>}
          {custom && !seat.managed_local && (
            <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); void saveModel(value.trim()) }}>
              <label className="block min-w-0 flex-1 text-xs">
                Model ID
                <input className="theme-input mt-1 w-full" maxLength={80} value={value} disabled={busy} onChange={event => setValue(event.target.value)} />
              </label>
              <button className="btn-primary px-3 py-2 text-xs" disabled={busy || !value.trim()}>Save</button>
            </form>
          )}
        </>
      )}
      {notice && <p role="status" className="text-xs">{notice}</p>}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {!seat && !error && <p className="text-xs">Loading models…</p>}
    </section>
  )
}

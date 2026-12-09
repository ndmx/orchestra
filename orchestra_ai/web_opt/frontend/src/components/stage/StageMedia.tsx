'use client'

import { useState } from 'react'
import { apiUrl } from '@/lib/api'

export type StageImage = { id: string; name: string; url: string }

export default function StageMedia({ onShow, suggestion }: { suggestion?: string; onShow: (card: { title: string; items: string[]; speaker: string; image: StageImage; focus?: string }) => void }) {
  const [images, setImages] = useState<StageImage[]>([])
  const [selected, setSelected] = useState('')
  const [focus, setFocus] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [generating, setGenerating] = useState(false)

  const request = async (path: string, options?: RequestInit) => {
    const response = await fetch(`${apiUrl()}/stage/${path}`, options)
    const body = await response.json().catch(() => null)
    if (!response.ok) throw new Error(body?.detail || 'Could not update stage images.')
    return body
  }

  const load = async () => {
    setError('')
    try {
      const library: StageImage[] = await request('assets')
      setImages(library)
      setSelected(previous => previous || library[0]?.id || '')
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  const add = async (file: File) => {
    setBusy(true)
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      const image: StageImage = await request('assets', { method: 'POST', body })
      setImages(previous => [...previous, image])
      setSelected(image.id)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const generate = async () => {
    setGenerating(true)
    setError('')
    try {
      const image: StageImage = await request('assets/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim() }),
      })
      setImages(previous => [...previous, image])
      setSelected(image.id)
      setPrompt('')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setGenerating(false)
    }
  }

  const show = async () => {
    setBusy(true)
    setError('')
    try {
      const card = await request('card', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_id: selected, focus: focus || null }),
      })
      onShow(card)
      setOpen(false)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative">
      <button type="button" aria-expanded={open} className="btn-secondary px-3 py-1.5 text-xs" onClick={() => {
        setOpen(!open)
        if (!open) void load()
      }}>{generating ? 'Generating image…' : 'Stage images'}</button>
      {open && (
        <div className="theme-panel absolute right-0 top-full z-50 mt-2 w-72 max-w-[85vw] max-h-[72vh] space-y-3 overflow-y-auto border p-3 shadow-xl">
          <label className="block text-xs">
            Add an image
            <input type="file" accept="image/png,image/jpeg,image/webp" className="theme-input mt-1 w-full text-xs" disabled={busy} onChange={event => {
              const file = event.currentTarget.files?.[0]
              if (file) void add(file)
              event.currentTarget.value = ''
            }} />
          </label>
          <label className="block text-xs">
            Image
            <select value={selected} onChange={event => setSelected(event.target.value)} className="theme-input mt-1 w-full text-xs" disabled={busy || !images.length}>
              {!images.length && <option value="">No images uploaded</option>}
              {images.map(image => <option key={image.id} value={image.id}>{image.name}</option>)}
            </select>
          </label>
          <label className="block text-xs">
            Highlight
            <select value={focus} onChange={event => setFocus(event.target.value)} className="theme-input mt-1 w-full text-xs">
              <option value="">None</option>
              <option value="top-left">Top left</option><option value="top-right">Top right</option>
              <option value="center">Center</option>
              <option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option>
            </select>
          </label>
          {images.find(image => image.id === selected) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${apiUrl()}${images.find(image => image.id === selected)?.url}`} alt="Selected image preview" className="max-h-28 w-full rounded object-contain" />
          )}
          <label className="block text-xs">
            Generate an image
            <input value={prompt} maxLength={500} onChange={event => setPrompt(event.target.value)} className="theme-input mt-1 w-full text-xs" placeholder="Describe the visual" />
          </label>
          <div className="flex flex-wrap gap-2">
            {suggestion && <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setPrompt(suggestion)}>Use agent suggestion</button>}
            <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={!prompt.trim() || generating} onClick={() => void generate()}>
              {generating ? 'Generating…' : 'Generate preview'}
            </button>
          </div>
          <p className="text-xs text-[var(--theme-text-dim)]">Ask an agent to show an uploaded image by name, or put it on stage yourself.</p>
          <button type="button" className="btn-primary px-3 py-2 text-xs" disabled={busy || !selected} onClick={() => void show()}>Put on stage</button>
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        </div>
      )}
    </div>
  )
}

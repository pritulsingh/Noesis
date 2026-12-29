import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, ArrowLeft, ArrowRight, CheckCircle2, Copy, LoaderCircle, X } from 'lucide-react'
import type { z } from 'zod'
import type { pagination } from './api'

export function Brand() {
  return (
    <div className="flex items-center gap-2.5 font-bold text-xl tracking-tight">
      <span className="brand">
        <Activity size={23} strokeWidth={2.6} />
      </span>
      Noesis
    </div>
  )
}
export const dateTime = (s: string) =>
  new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export function notify(message: string) {
  window.dispatchEvent(new CustomEvent('notice', { detail: message }))
}
export function Toast() {
  const [text, set] = useState('')
  useEffect(() => {
    let timer: number
    function show(event: Event) {
      if (event instanceof CustomEvent && typeof event.detail === 'string') {
        set(event.detail)
        clearTimeout(timer)
        timer = window.setTimeout(() => set(''), 3500)
      }
    }
    window.addEventListener('notice', show)
    return () => {
      window.removeEventListener('notice', show)
      clearTimeout(timer)
    }
  }, [])
  return (
    <div role="status" className="fixed z-50 bottom-5 inset-x-4 pointer-events-none">
      {text && (
        <div className="flex gap-2 items-center mx-auto w-fit rounded-xl bg-slate-900 px-5 py-3 text-white shadow-lg">
          <CheckCircle2 size={17} />
          {text}
        </div>
      )}
    </div>
  )
}

export function CopyButton({ value }: { value: string }) {
  const [label, set] = useState('Copy')
  useEffect(() => {
    if (label === 'Copy') return
    const timer = window.setTimeout(() => set('Copy'), 2500)
    return () => clearTimeout(timer)
  }, [label])
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set('Copied')
        } catch {
          set('Select and copy manually')
        }
      }}
    >
      <Copy />
      {label}
    </button>
  )
}

export function Dialog({
  title,
  children,
  close,
  busy = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      aria-labelledby="title"
    >
      <div className="flex justify-between items-center mb-5">
        <h2 id="title">{title}</h2>
        <button className="icon" disabled={busy} aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Heading({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="flex gap-4 flex-wrap justify-between items-center mb-6">
      <div className="min-w-0">
        <h1>{title}</h1>
        {description && <p className="mt-1">{description}</p>}
      </div>
      {children}
    </div>
  )
}
export function Loading() {
  return (
    <div role="status" className="center">
      <LoaderCircle className="animate-spin" />
      Loading…
    </div>
  )
}
export function Failure({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap gap-3 items-center text-red-700 my-3">
      {error.message}
      {retry && <button onClick={retry}>Retry</button>}
    </div>
  )
}
export function Pager({
  data,
  onPage,
}: {
  data: z.infer<typeof pagination>
  onPage: (p: number) => void
}) {
  const { page, totalPages, total } = data
  return (
    <div className="flex justify-between gap-3 items-center p-4 text-sm">
      <p>
        {total} {total === 1 ? 'result' : 'results'} · Page {page} of {totalPages || 1}
      </p>
      <div className="flex gap-2">
        <button aria-label="Previous page" disabled={page === 1} onClick={() => onPage(page - 1)}>
          <ArrowLeft />
        </button>
        <button
          aria-label="Next page"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}

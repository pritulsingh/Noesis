import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Box, Plus, Pencil, KeyRound, Trash2, ShieldAlert, Terminal } from 'lucide-react'
import { z } from 'zod'
import { api, cache, project, type Project, type User } from './api'
import { CopyButton, Dialog, Failure, Heading, notify } from './ui'

const issued = z.object({ project, apiKey: z.string() })
type Action = { kind: 'Create' } | { kind: 'Rename' | 'Delete' | 'Rotate key'; target: Project }
interface Props {
  projects: Project[]
  user: User
  active?: Project
  settings?: boolean
}

export function Projects({ projects, active, user, settings }: Props) {
  const [action, set] = useState<Action>()
  const [secret, reveal] = useState<z.infer<typeof issued>>()
  const navigate = useNavigate()
  const mutation = useMutation({
    mutationFn: async ({ action, name }: { action: Action; name: string }) => {
      const { kind } = action
      const path = kind === 'Create' ? '/projects' : '/projects/' + action.target.id
      if (kind === 'Create' || kind === 'Rename') {
        const valid = z.string().trim().min(1).max(100).safeParse(name)
        if (!valid.success) throw new Error('Enter a name between 1 and 100 characters.')
        if (kind === 'Create') {
          const result = await api(path, issued, 'POST', { name: valid.data })
          // Cache only the public project. Keep the key local to the issuance dialog.
          cache.setQueryData(['projects', user.id], { projects: [result.project, ...projects] })
          reveal(result)
        } else await api(path, z.object({ project }), 'PATCH', { name: valid.data })
      } else if (kind === 'Rotate key') reveal(await api(path + '/rotate-key', issued, 'POST'))
      else await api(path, z.undefined(), 'DELETE')
    },
    onSuccess: async (_, { action }) => {
      set(undefined)
      if (action.kind === 'Delete') {
        cache.removeQueries({ queryKey: ['project', action.target.id] })
        if (settings) navigate('/projects', { replace: true })
        notify('Project archived')
      }
      if (action.kind === 'Rename') notify('Project renamed')
      await cache.invalidateQueries({ queryKey: ['projects', user.id] })
    },
  })
  function open(a: Action) {
    mutation.reset()
    set(a)
  }
  function actions(p: Project) {
    return (
      <div className="flex flex-wrap gap-2">
        <button onClick={() => open({ kind: 'Rename', target: p })}>
          <Pencil />
          Rename
        </button>
        <button onClick={() => open({ kind: 'Rotate key', target: p })}>
          <KeyRound />
          Rotate key
        </button>
        <button className="danger" onClick={() => open({ kind: 'Delete', target: p })}>
          <Trash2 />
          Delete
        </button>
      </div>
    )
  }
  function finish() {
    if (!secret) return
    reveal(undefined)
    if (!settings) navigate('/p/' + secret.project.id + '/overview')
  }
  return (
    <>
      {settings && active ? (
        <>
          <Heading title="Settings" description="Manage your project and server integration." />
          <section className="card pad space-y-4">
            <h2>Project configuration</h2>
            <strong className="block break-all">{active.name}</strong>
            <div className="flex gap-2 flex-wrap items-center">
              <span className="muted">Project ID</span>
              <code className="break-all">{active.id}</code>
              <CopyButton value={active.id} />
            </div>
            <p>
              Rotating the key immediately revokes the current key. Save the new key when it
              appears.
            </p>
            {actions(active)}
          </section>
          <Integration />
        </>
      ) : (
        <>
          <Heading title="Projects" description="Choose a project to explore its errors.">
            <button className="primary" onClick={() => open({ kind: 'Create' })}>
              <Plus />
              Create project
            </button>
          </Heading>
          {!projects.length ? (
            <div className="card center py-20!">
              <Box size={36} className="text-teal-600" />
              <h2>Create your first project</h2>
              <p>Each project has its own API key and issue history.</p>
            </div>
          ) : (
            <div className="card divide-y">
              {projects.map((p) => (
                <div key={p.id} className="pad flex items-center gap-4 flex-wrap">
                  <div className="tile">
                    <Box />
                  </div>
                  <div className="flex-1 min-w-36">
                    <Link className="break-all" to={'/p/' + p.id + '/overview'}>
                      {p.name}
                    </Link>
                    {active?.id === p.id && <span className="badge resolved ml-2">Selected</span>}
                    <p className="mt-1 text-xs">
                      Created {new Date(p.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  {actions(p)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {action && !secret && (
        <Dialog
          title={action.kind + (action.kind === 'Rotate key' ? '' : ' project')}
          close={() => set(undefined)}
          busy={mutation.isPending}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              mutation.mutate({
                action,
                name: String(new FormData(e.currentTarget).get('name') ?? ''),
              })
            }}
          >
            {action.kind === 'Create' || action.kind === 'Rename' ? (
              <label>
                Project name
                <input
                  autoFocus
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={action.kind === 'Rename' ? action.target.name : ''}
                  placeholder="e.g. Payments API"
                />
              </label>
            ) : (
              <p className="break-words">
                {action.kind === 'Delete'
                  ? 'Archive ' +
                    action.target.name +
                    '? This revokes the key and hides all issue history. You cannot undo this here.'
                  : 'Revoke the current key for ' +
                    action.target.name +
                    '? Update every integration with the new key.'}
              </p>
            )}
            {(action.kind === 'Create' || action.kind === 'Rotate key') && (
              <p className="mt-4">Your new API key will be shown only once.</p>
            )}
            {mutation.error && <Failure error={mutation.error} />}
            <div className="dialog-actions">
              <button type="button" disabled={mutation.isPending} onClick={() => set(undefined)}>
                Cancel
              </button>
              <button
                disabled={mutation.isPending}
                className={action.kind === 'Delete' ? 'destructive' : 'primary'}
              >
                {mutation.isPending ? 'Saving…' : action.kind}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {secret && (
        <Dialog title="Save your API key" close={finish}>
          <p className="flex gap-2 items-start text-amber-800!">
            <ShieldAlert className="shrink-0" />
            This key is shown only once. Store it securely on your server before closing.
          </p>
          <pre className="my-5 whitespace-pre-wrap break-all">{secret.apiKey}</pre>
          <div className="dialog-actions">
            <CopyButton value={secret.apiKey} />
            <button className="primary" onClick={finish}>
              Done
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

function Integration() {
  const url = window.location.origin + '/api/ingest'
  const payload = {
    message: 'Database connection timeout',
    service: 'payment-service',
    severity: 'high',
  }
  const examples: [string, string][] = [
    [
      'cURL',
      "printf 'X-API-Key: %s\\n' \"$NOESIS_KEY\" | curl --fail-with-body '" +
        url +
        "' -H @- -H 'Content-Type: application/json' --data '" +
        JSON.stringify(payload) +
        "'",
    ],
    [
      'Node.js fetch',
      "const key = process.env.NOESIS_KEY\nif (!key) throw new Error('Set NOESIS_KEY')\nconst response = await fetch('" +
        url +
        "', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json', 'X-API-Key': key },\n  body: JSON.stringify(" +
        JSON.stringify(payload) +
        ")\n})\nif (!response.ok) throw new Error('Ingestion failed: ' + response.status)\nconsole.log(await response.json())",
    ],
  ]
  return (
    <section className="card pad mt-5">
      <h2 className="flex items-center gap-2">
        <Terminal size={18} />
        Integration
      </h2>
      <p className="mt-2">
        Set <code>NOESIS_KEY</code> in your server environment. Keep it out of browser code.
      </p>
      {examples.map(([name, code]) => (
        <div className="mt-6" key={name}>
          <div className="flex justify-between items-center mb-2">
            <strong>{name}</strong>
            <CopyButton value={code} />
          </div>
          <pre className="whitespace-pre-wrap break-all">{code}</pre>
        </div>
      ))}
    </section>
  )
}

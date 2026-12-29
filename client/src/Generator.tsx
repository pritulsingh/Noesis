import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Database, LockKeyhole, CloudOff, Braces, Shuffle, Layers, ArrowRight } from 'lucide-react'
import { z } from 'zod'
import { api, refresh, type Project } from './api'
import { Failure, Heading, notify } from './ui'

const presets = [
  {
    type: 'database',
    label: 'Database timeout',
    icon: Database,
    description: 'Connection timeout in payment-service',
  },
  {
    type: 'auth',
    label: 'Authentication failure',
    icon: LockKeyhole,
    description: 'Invalid session in auth-service',
  },
  {
    type: 'external',
    label: 'External API failure',
    icon: CloudOff,
    description: 'HTTP 503 from the gateway',
  },
  {
    type: 'runtime',
    label: 'Runtime error',
    icon: Braces,
    description: 'Undefined property in the web app',
  },
  {
    type: 'random',
    label: 'Random error',
    icon: Shuffle,
    description: 'One of the four scenarios above',
  },
  {
    type: 'repeat',
    label: '10 repeated errors',
    icon: Layers,
    description: 'Ten database timeouts in one group',
  },
]
export function Generator({ project }: { project: Project }) {
  const run = useMutation({
    mutationFn: (type: string) =>
      api(
        '/projects/' + project.id + '/test-errors',
        z.object({ issueId: z.string(), generated: z.number(), occurrenceCount: z.number() }),
        'POST',
        { type },
      ),
    onSuccess: () => notify('Test events recorded'),
    onSettled: () => refresh(project.id),
  })
  return (
    <>
      <Heading
        title="Test generator"
        description="Choose a scenario to send real test events into this project."
      />
      <div className="card pad mb-5">
        <strong className="break-all">{project.name}</strong>
        <p className="mt-1">
          These events affect dashboard totals and can reopen resolved issues. Each is marked as
          test data.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {presets.map(({ type, label, icon: Icon, description }) => (
          <button
            key={type}
            disabled={run.isPending}
            className="preset"
            onClick={() => run.mutate(type)}
          >
            <span className="tile mb-3">
              <Icon />
            </span>
            <strong>{label}</strong>
            <span className="muted font-normal">{description}</span>
            <span className="flex gap-2 text-teal-700 items-center mt-3">
              {run.isPending && run.variables === type ? 'Sending…' : 'Generate'}
              <ArrowRight />
            </span>
          </button>
        ))}
      </div>
      {run.error && <Failure error={run.error} />}
      {run.data && (
        <div className="card pad mt-5 flex gap-4 flex-wrap items-center justify-between">
          <p>
            Generated {run.data.generated} · Group now has {run.data.occurrenceCount} occurrences
          </p>
          <Link to={'/p/' + project.id + '/issues/' + run.data.issueId}>View issue →</Link>
        </div>
      )}
    </>
  )
}

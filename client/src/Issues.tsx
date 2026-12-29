import { useEffect, useState } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Bug,
  Hash,
  Clock3,
  CalendarDays,
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  EyeOff,
  RotateCcw,
  Search,
  ChevronRight,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { z } from 'zod'
import { api, issue, occurrence, pagination, levels, statuses, refresh, type Issue } from './api'
import { Heading, Loading, Failure, Pager, dateTime, notify, CopyButton } from './ui'

export function Badge({ value }: { value: string }) {
  return <span className={'badge ' + value}>{value}</span>
}
interface Sort {
  field: string
  order: string
  choose: (key: string) => void
}
export function IssueTable({ rows, id, sort }: { rows: Issue[]; id: string; sort?: Sort }) {
  const navigate = useNavigate()
  function column(field: string, label: string) {
    const selected = field === sort?.field
    const Icon = selected ? (sort.order === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <th aria-sort={selected ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined}>
        {sort ? (
          <button className="sort" onClick={() => sort.choose(field)}>
            {label}
            <Icon />
          </button>
        ) : (
          label
        )}
      </th>
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className={sort ? 'sortable' : ''}>
        <thead>
          <tr>
            <th>Issue</th>
            <th>Severity</th>
            <th>Status</th>
            {column('occurrenceCount', 'Events')}
            {sort && column('firstSeen', 'First seen')}
            {column('lastSeen', 'Last seen')}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const to = '/p/' + id + '/issues/' + row.id
            return (
              <tr
                key={row.id}
                onClick={(e) => {
                  if (!(e.target instanceof Element && e.target.closest('a'))) navigate(to)
                }}
              >
                <td>
                  <Link className="issue-link" title={row.message} to={to}>
                    {row.message}
                  </Link>
                  <p className="text-xs truncate font-mono">
                    {row.service} · {row.id.slice(-6)}
                  </p>
                </td>
                <td>
                  <Badge value={row.severity} />
                </td>
                <td>
                  <Badge value={row.status} />
                </td>
                <td className="tabular-nums font-medium">
                  {row.occurrenceCount.toLocaleString()}
                  <span className="sm:hidden">
                    {row.occurrenceCount === 1 ? ' event' : ' events'}
                  </span>
                </td>
                {sort && (
                  <td>
                    <span className="sm:hidden">First seen </span>
                    {dateTime(row.firstSeen)}
                  </td>
                )}
                <td>
                  <span className="sm:hidden">Last seen </span>
                  {dateTime(row.lastSeen)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function Issues({ id }: { id: string }) {
  const [search, setSearch] = useState('')
  const [service, setService] = useState('')
  const [status, setStatus] = useState('')
  const [severity, setSeverity] = useState('')
  const [sort, setSort] = useState({ field: 'lastSeen', order: 'desc' })
  const [page, setPage] = useState(1)
  const [text, setText] = useState({ search: '', service: '' })
  useEffect(() => {
    if (text.search === search.trim() && text.service === service.trim()) return
    const t = setTimeout(() => {
      setText({ search: search.trim(), service: service.trim() })
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search, service, text])
  const params = new URLSearchParams({
    sortBy: sort.field,
    order: sort.order,
    page: String(page),
    limit: '10',
  })
  for (const [key, value] of Object.entries({ ...text, status, severity }))
    if (value) params.set(key, value)
  const query = useQuery({
    queryKey: ['project', id, 'issues', params.toString()],
    queryFn: () =>
      api('/projects/' + id + '/issues?' + params, z.object({ issues: issue.array(), pagination })),
  })
  function choose(field: string) {
    setSort({ field, order: field === sort.field && sort.order === 'desc' ? 'asc' : 'desc' })
    setPage(1)
  }
  return (
    <>
      <Heading title="Issues" description="Search grouped errors and manage their status." />
      <div className="card overflow-hidden">
        <div className="p-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="field">
            <Search />
            <input
              aria-label="Search issues"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={200}
              placeholder="Search messages…"
            />
          </div>
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All statuses</option>
            {statuses.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Severity"
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All severities</option>
            {levels.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            aria-label="Service"
            type="search"
            placeholder="Exact service"
            maxLength={100}
            value={service}
            onChange={(e) => setService(e.target.value)}
          />
        </div>
        {query.isPending ? (
          <Loading />
        ) : query.error ? (
          <Failure error={query.error} retry={() => query.refetch()} />
        ) : (
          <>
            {query.data.issues.length ? (
              <IssueTable rows={query.data.issues} sort={{ ...sort, choose }} id={id} />
            ) : (
              <div className="center">
                <h2>No matching issues</h2>
                <p>Adjust your filters or generate a test event.</p>
                <Link to={'/p/' + id + '/generator'}>Open test generator</Link>
              </div>
            )}
            <Pager data={query.data.pagination} onPage={setPage} />
          </>
        )}
      </div>
    </>
  )
}

export function Detail({ id }: { id: string }) {
  const { issueId } = useParams()
  const [page, setPage] = useState(1)
  const path = '/projects/' + id + '/issues/' + issueId
  const key = ['project', id, 'issue', issueId]
  const query = useQuery({
    queryKey: key,
    queryFn: () => api(path, z.object({ issue, recentOccurrences: occurrence.array() })),
  })
  const history = useQuery({
    queryKey: [...key, 'history', page],
    queryFn: () =>
      api(
        path + '/occurrences?limit=5&page=' + page,
        z.object({ occurrences: occurrence.array(), pagination }),
      ),
  })
  const change = useMutation({
    mutationFn: (status: Issue['status']) =>
      api(path + '/status', z.object({ issue }), 'PATCH', { status }),
    onSuccess: async () => {
      await refresh(id)
      notify('Status updated')
    },
  })
  if (query.isPending) return <Loading />
  if (query.error)
    return (
      <>
        <Link to={'/p/' + id + '/issues'}>Back to issues</Link>
        <Failure error={query.error} retry={() => query.refetch()} />
      </>
    )
  const item = query.data.issue
  const latest = query.data.recentOccurrences[0]
  return (
    <div className="space-y-5">
      <Link className="inline-flex gap-2 items-center" to={'/p/' + id + '/issues'}>
        <ArrowLeft size={15} />
        All issues
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className={'bug ' + item.severity}>
            <Bug size={23} />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl">{item.message}</h1>
            <div className="flex mt-2 items-center gap-2 flex-wrap">
              <Badge value={item.severity} />
              <Badge value={item.status} />
              <code className="break-all muted">{item.service}</code>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.status !== 'resolved' && (
            <button
              disabled={change.isPending}
              className="primary"
              onClick={() => change.mutate('resolved')}
            >
              <Check />
              Resolve
            </button>
          )}
          {item.status !== 'open' && (
            <button disabled={change.isPending} onClick={() => change.mutate('open')}>
              <RotateCcw />
              Reopen
            </button>
          )}
          {item.status !== 'ignored' && (
            <button disabled={change.isPending} onClick={() => change.mutate('ignored')}>
              <EyeOff />
              Ignore
            </button>
          )}
        </div>
      </div>
      {change.error && <Failure error={change.error} />}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_310px] items-start">
        <section className="card pad xl:col-start-2 xl:row-start-1">
          <h2>Issue details</h2>
          <dl className="facts">
            <div>
              <dt>
                <Hash />
                Occurrences
              </dt>
              <dd>{item.occurrenceCount}</dd>
            </div>
            <div>
              <dt>
                <CalendarDays />
                First seen
              </dt>
              <dd>{dateTime(item.firstSeen)}</dd>
            </div>
            <div>
              <dt>
                <Clock3 />
                Last seen
              </dt>
              <dd>{dateTime(item.lastSeen)}</dd>
            </div>
          </dl>
          <div className="border-t pt-4">
            <div className="flex justify-between items-center mb-2">
              <strong>Fingerprint</strong>
              <CopyButton value={item.fingerprint} />
            </div>
            <code className="break-all text-xs muted">{item.fingerprint}</code>
          </div>
          {latest?.metadata && (
            <div className="border-t mt-5 pt-4">
              <strong>Latest metadata</strong>
              {Object.entries(latest.metadata).map(([k, v]) => (
                <div key={k} className="mt-3 flex gap-3 flex-wrap justify-between text-xs">
                  <span className="muted">{k}</span>
                  <code className="break-all">{v}</code>
                </div>
              ))}
            </div>
          )}
        </section>
        <div className="min-w-0 space-y-5">
          <div className="card pad">
            <div className="flex justify-between items-center mb-4">
              <h2>Latest stack trace</h2>
              {latest?.stackTrace && <CopyButton value={latest.stackTrace} />}
            </div>
            {latest?.stackTrace ? (
              <pre className="trace">
                {latest.stackTrace.split('\n').map((line, i) => (
                  <span key={i}>
                    <i aria-hidden="true">{i + 1}</i>
                    {line}
                    {'\n'}
                  </span>
                ))}
              </pre>
            ) : (
              <p>No stack trace recorded for this occurrence.</p>
            )}
          </div>
          <section className="card">
            <h2 className="pad">Occurrence history</h2>
            {history.isPending ? (
              <Loading />
            ) : history.error ? (
              <Failure error={history.error} retry={() => history.refetch()} />
            ) : (
              <>
                {!history.data.occurrences.length && <p className="pad">No saved occurrences.</p>}
                {history.data.occurrences.map((o) => (
                  <details key={o.id} className="border-t px-5">
                    <summary className="flex items-center gap-3 py-4 cursor-pointer">
                      <ChevronRight size={16} />
                      {dateTime(o.occurredAt)}
                      <code className="text-xs muted hidden sm:inline">{o.id.slice(-8)}</code>
                      <span className="muted ml-auto">{o.metadata?.environment}</span>
                    </summary>
                    <pre className="mb-4">
                      {o.stackTrace ?? 'No stack trace'}
                      {o.metadata && '\n\n' + JSON.stringify(o.metadata, null, 2)}
                    </pre>
                  </details>
                ))}
                <Pager data={history.data.pagination} onPage={setPage} />
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

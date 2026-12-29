import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Activity, Layers, CircleAlert, CircleCheck, RefreshCw, ArrowRight } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api, dashboard, levels, type Project } from './api'
import { Loading, Failure, Heading } from './ui'
import { IssueTable } from './Issues'

const colors = { critical: '#df435a', high: '#ed8935', medium: '#eabd3e', low: '#5487db' }
export default function Home({ project }: { project: Project }) {
  const query = useQuery({
    queryKey: ['project', project.id, 'dashboard'],
    queryFn: () => api('/projects/' + project.id + '/dashboard', dashboard),
  })
  if (query.isPending) return <Loading />
  if (query.error) return <Failure error={query.error} retry={() => query.refetch()} />
  const data = query.data
  const parts = levels.options.map((name) => ({
    name,
    value: data.severityDistribution[name],
    fill: colors[name],
  }))
  const stats = [
    { label: 'Total issues', value: data.totalIssues, icon: Layers, tone: 'violet' },
    { label: 'Open issues', value: data.statusCounts.open, icon: CircleAlert, tone: 'rose' },
    { label: 'Resolved', value: data.statusCounts.resolved, icon: CircleCheck, tone: 'green' },
    { label: 'Total occurrences', value: data.totalOccurrences, icon: Activity, tone: 'blue' },
  ]
  return (
    <>
      <Heading title="Overview" description="Project health and error trends.">
        <button disabled={query.isFetching} onClick={() => query.refetch()}>
          <RefreshCw className={query.isFetching ? 'animate-spin' : ''} />
          Refresh
        </button>
      </Heading>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 lg:gap-5">
        {stats.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="card stat">
            <div className="flex items-center justify-between gap-1">
              <p>{label}</p>
              <span className={'tile ' + tone}>
                <Icon size={17} />
              </span>
            </div>
            <strong>{value.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <div className="grid min-[1170px]:grid-cols-[1.6fr_1fr] gap-5 my-5">
        <section className="card pad min-w-0">
          <div className="flex items-center justify-between">
            <h2>Error activity</h2>
            <span className="muted text-xs">7 days · UTC</span>
          </div>
          <div className="h-48 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.dailyActivity}
                margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="activity" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#14b8a6" stopOpacity={0.015} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--line)" />
                <XAxis
                  tickFormatter={(s: string) =>
                    new Date(s).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      timeZone: 'UTC',
                    })
                  }
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                  fontSize={11}
                />
                <YAxis
                  allowDecimals={false}
                  width={36}
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--panel)',
                    borderColor: 'var(--line)',
                    borderRadius: 8,
                  }}
                />
                <Area
                  isAnimationActive={false}
                  type="monotone"
                  name="Occurrences"
                  dataKey="count"
                  stroke="var(--trend)"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: 'var(--panel)' }}
                  fill="url(#activity)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <ul className="sr-only">
            {data.dailyActivity.map((day) => (
              <li key={day.date}>
                {day.date}: {day.count}
              </li>
            ))}
          </ul>
        </section>
        <section className="card pad">
          <h2>Severity distribution</h2>
          <div className="flex items-center justify-around gap-4 min-h-48 mt-4 flex-wrap">
            <div className="relative size-40">
              {data.totalIssues ? (
                <PieChart width={160} height={160}>
                  <Pie
                    isAnimationActive={false}
                    data={parts}
                    dataKey="value"
                    stroke="var(--panel)"
                    innerRadius={58}
                    outerRadius={78}
                    startAngle={90}
                    endAngle={-270}
                  />
                </PieChart>
              ) : (
                <div className="rounded-full size-full border-[18px] border-slate-100!" />
              )}
              <div className="absolute inset-0 flex flex-col justify-center items-center">
                <strong className="text-2xl">{data.totalIssues}</strong>
                <p className="text-xs">Issues</p>
              </div>
            </div>
            <ul className="space-y-3 min-w-28">
              {parts.map((p) => (
                <li className="flex items-center gap-2 capitalize" key={p.name}>
                  <span className="size-2 rounded-full" style={{ background: p.fill }} />
                  {p.name}
                  <strong className="ml-auto">{p.value}</strong>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between pad">
          <h2>Recent issues</h2>
          <Link className="flex items-center gap-2" to={'/p/' + project.id + '/issues'}>
            View all <ArrowRight size={15} />
          </Link>
        </div>
        {data.recentIssues.length ? (
          <IssueTable rows={data.recentIssues} id={project.id} />
        ) : (
          <div className="center border-t">
            <CircleCheck className="text-teal-600" />
            <strong>No issues recorded</strong>
            <Link to={'/p/' + project.id + '/generator'}>Generate your first test error</Link>
          </div>
        )}
      </section>
    </>
  )
}

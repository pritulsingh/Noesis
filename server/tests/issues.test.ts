import './database.js'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, test } from 'vitest'
import { z } from 'zod'
import { createApp } from '../src/app.js'
import { parseEnv } from '../src/env.js'
import { ingest } from '../src/ingest/service.js'
import { Issue } from '../src/ingest/issue.model.js'
import { Occurrence } from '../src/ingest/occurrence.model.js'
import type { Severity } from '../src/ingest/validation.js'
import { dashboard } from '../src/issues/dashboard.js'

const env = parseEnv({ NODE_ENV: 'test' })
const origin = env.CLIENT_ORIGIN
const app = createApp(env)

async function setup() {
  const agent = request.agent(app)
  await agent.post('/api/auth/register').set('Origin', origin).send({
    name: 'Owner', email: randomUUID() + '@example.com', password: 'test account passphrase',
  }).expect(201)
  const response = await agent.post('/api/projects').set('Origin', origin)
    .send({ name: 'Example' }).expect(201)
  const id = z.string().parse(response.body.project.id)
  const url = '/api/projects/' + id
  const key = z.string().parse(response.body.apiKey)
  return { agent, url, id, key }
}

function event(projectId: string, message: string, severity: Severity = 'high', service = 'api') {
  return ingest(projectId, { message, severity, service })
}

test('literal message search combines with service, severity and status and validates query fields', async () => {
  const { agent, id, url } = await setup()
  const path = url + '/issues'
  const target = await event(id, 'Error [503] a.b')
  await event(id, 'Error [503] aXb')
  await event(id, 'Error [503] a.b', 'low', 'worker')
  const result = await agent.get(path).query({
    search: '[503] A.B', service: 'API', severity: 'high', status: 'open',
  }).expect(200)
  expect(result.body.issues).toHaveLength(1)
  expect(result.body.issues[0].id).toBe(target.issueId)
  for (const query of ['status=bad', 'severity=1', 'limit=101', 'limit=0', 'page=1.5',
    'sortBy=message', 'order=up', 'service=a&service=b', 'extra=true', 'search=', 'search=%00']) {
    await agent.get(path + '?' + query).expect(400)
  }
  await agent.get(path + '/bad').expect(400)
  await agent.get(path + '/' + target.issueId + '/occurrences?page=0').expect(400)
  await agent.get(url + '/dashboard?extra=true').expect(400)
})

test('issue sorting and paging use stable ordering for all three fields', async () => {
  const { agent, id, url } = await setup()
  const first = await event(id, 'A')
  const second = await event(id, 'B')
  await event(id, 'A')
  await Issue.updateOne({ _id: first.issueId }, { firstSeen: new Date(1000), lastSeen: new Date(3000) })
  await Issue.updateOne({ _id: second.issueId }, { firstSeen: new Date(2000), lastSeen: new Date(2000) })
  for (const sortBy of ['occurrenceCount', 'lastSeen', 'firstSeen']) {
    const path = url + '/issues'
    const query = { sortBy, limit: 1 }
    const one = await agent.get(path).query(query).expect(200)
    const two = await agent.get(path).query({ ...query, page: 2 }).expect(200)
    const asc = await agent.get(path).query({ ...query, order: 'asc' }).expect(200)
    expect(one.body.issues[0].message).toBe(sortBy === 'firstSeen' ? 'B' : 'A')
    expect(two.body.issues[0].id).not.toBe(one.body.issues[0].id)
    expect(asc.body.issues).toEqual(two.body.issues)
    expect(two.body.pagination).toEqual({ total: 2, totalPages: 2, page: 2, limit: 1 })
  }
})

test('details and paginated history redact secrets and omit invalid historical metadata', async () => {
  const { agent, id, url } = await setup()
  const entry = await ingest(id, {
    service: 'api', severity: 'critical', message: 'Failure password=private',
    stackTrace: 'Authorization: Bearer private\n at fn()\nhttps://user:private@host/path',
    metadata: { environment: 'test', requestId: 'token:private' },
  })
  const path = url + '/issues/' + entry.issueId
  const details = await agent.get(path).expect(200)
  expect(details.text).not.toContain('private')
  expect(details.body.issue.fingerprint).toMatch(/^[a-f0-9]{64}$/)
  expect(details.body.recentOccurrences[0].metadata).toEqual({ environment: 'test', requestId: '[redacted]' })
  expect(details.body.recentOccurrences[0].stackTrace).toContain('at fn()')
  await Occurrence.updateOne({ _id: entry.occurrenceId }, {
    occurredAt: new Date(0), metadata: { secret: 'private' },
  })
  for (let i = 0; i < 5; i++) await event(id, 'Failure password=private', 'critical')
  const recent = await agent.get(path).expect(200)
  expect(recent.body.recentOccurrences).toHaveLength(5)
  const history = await agent.get(path + '/occurrences?page=2&limit=5').expect(200)
  expect(history.body.pagination).toEqual({ page: 2, limit: 5, total: 6, totalPages: 2 })
  expect(history.body.occurrences[0].id).toBe(entry.occurrenceId)
  expect(history.text).not.toContain('private')
  expect(history.body.occurrences[0].metadata).toBeUndefined()
})

test('status changes preserve recurrence rules and require the configured origin', async () => {
  const { agent, url, id, key } = await setup()
  const { issueId } = await event(id, 'Timeout')
  const path = url + '/issues/' + issueId + '/status'
  await agent.patch(path).send({ status: 'ignored' }).expect(403)
  await agent.patch(path).set('Origin', origin).send({ status: 'closed' }).expect(400)
  await agent.patch(path).set('Origin', origin).send({ status: 'open', occurrenceCount: 0 }).expect(400)
  for (const status of ['resolved', 'ignored', 'open']) {
    const result = await agent.patch(path).set('Origin', origin).send({ status }).expect(200)
    expect(result.body.issue.status).toBe(status)
    const recurrence = await request(app).post('/api/ingest').set('X-API-Key', key)
      .send({ service: 'api', message: 'Timeout', severity: 'high' }).expect(201)
    expect(recurrence.body.status).toBe(status === 'ignored' ? 'ignored' : 'open')
  }
})

test('empty projects return zero counts and seven zero-filled dates', async () => {
  const { agent, url } = await setup()
  const result = await agent.get(url + '/dashboard').expect(200)
  expect(result.body.totalIssues).toBe(0)
  expect(result.body.totalOccurrences).toBe(0)
  expect(result.body.statusCounts).toEqual({ open: 0, resolved: 0, ignored: 0 })
  expect(result.body.severityDistribution).toEqual({ low: 0, medium: 0, high: 0, critical: 0 })
  expect(result.body.recentIssues).toEqual([])
  expect(result.body.dailyActivity).toHaveLength(7)
  for (const day of result.body.dailyActivity) expect(day.count).toBe(0)
  await agent.get(url + '/issues').expect(200, {
    issues: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  })
})

test('dashboard counts actual history, isolates projects and handles UTC boundaries', async () => {
  const { agent, id, url } = await setup()
  const a = await event(id, 'A', 'critical')
  const b = await event(id, 'B', 'low')
  const c = await event(id, 'C', 'low')
  await event((await setup()).id, 'Outside')
  await Issue.updateOne({ _id: a.issueId }, { status: 'resolved', occurrenceCount: 99 })
  await Issue.updateOne({ _id: b.issueId }, { status: 'ignored' })
  const now = new Date('2025-01-03T14:30:00Z')
  await Occurrence.updateOne({ _id: a.occurrenceId }, { occurredAt: new Date('2024-12-27T23:59:59.999Z') })
  await Occurrence.updateOne({ _id: b.occurrenceId }, { occurredAt: new Date('2024-12-28T00:00:00Z') })
  await Occurrence.updateOne({ _id: c.occurrenceId }, { occurredAt: now })
  const summary = await dashboard(id, now)
  expect(summary.dailyActivity.map(row => row.count)).toEqual([1, 0, 0, 0, 0, 0, 1])
  expect(summary.dailyActivity[0]?.date).toBe('2024-12-28')
  const result = await agent.get(url + '/dashboard').expect(200)
  expect(result.body.totalIssues).toBe(3)
  expect(result.body.totalOccurrences).toBe(3)
  expect(result.body.statusCounts).toEqual({ open: 1, resolved: 1, ignored: 1 })
  expect(result.body.severityDistribution).toEqual({ low: 2, medium: 0, high: 0, critical: 1 })
  expect(result.body.recentIssues).toHaveLength(3)
  expect(result.body.recentIssues[0].id).toBe(c.issueId)
})

test('all five routes require a session and active ownership, including after deletion', async () => {
  const owner = await setup()
  const other = await setup()
  const entry = await event(owner.id, 'Private')
  const otherEntry = await event(other.id, 'Separate')
  const path = owner.url + '/issues/' + entry.issueId
  async function denied(agent: ReturnType<typeof request.agent>, code: number) {
    for (const endpoint of [owner.url + '/dashboard', owner.url + '/issues', path, path + '/occurrences']) {
      await agent.get(endpoint).set('X-API-Key', owner.key).expect(code)
    }
    await agent.patch(path + '/status').set('Origin', origin).set('X-API-Key', owner.key)
      .send({ status: 'ignored' }).expect(code)
  }
  await denied(request.agent(app), 401)
  await denied(other.agent, 404)
  await other.agent.delete(owner.url).set('Origin', origin).expect(404)
  await owner.agent.get(path).expect(200)
  await owner.agent.delete(owner.url).set('Origin', origin).expect(204)
  await denied(owner.agent, 404)
  await request(app).post('/api/ingest').set('X-API-Key', owner.key)
    .send({ message: 'Private', severity: 'high', service: 'api' }).expect(401)
  const archived = await Issue.findById(entry.issueId).orFail()
  expect(archived.status).toBe('open')
  expect(await Occurrence.countDocuments({ issueId: archived._id })).toBe(1)
  await other.agent.get(other.url + '/issues/' + otherEntry.issueId).expect(200)
  const result = await other.agent.get(other.url + '/dashboard').expect(200)
  expect(result.body.totalOccurrences).toBe(1)
})

test('issue IDs cannot be used under a different project even for the same owner', async () => {
  const { agent, id } = await setup()
  const entry = await event(id, 'Only in first project')
  const second = await agent.post('/api/projects').set('Origin', origin).send({ name: 'Two' }).expect(201)
  const base = '/api/projects/' + second.body.project.id
  const path = base + '/issues/' + entry.issueId
  await agent.get(path).expect(404)
  await agent.get(path + '/occurrences').expect(404)
  await agent.patch(path + '/status').set('Origin', origin).send({ status: 'resolved' }).expect(404)
  const result = await agent.get(base + '/dashboard').expect(200)
  expect(result.body.totalOccurrences).toBe(0)
  expect((await Issue.findById(entry.issueId).orFail()).status).toBe('open')
})

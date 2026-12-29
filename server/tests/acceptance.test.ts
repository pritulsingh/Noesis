import './database.js'
import request from 'supertest'
import { expect, test } from 'vitest'
import { z } from 'zod'
import { createApp } from '../src/app.js'
import { parseEnv } from '../src/env.js'

const env = parseEnv({ NODE_ENV: 'test' })
const app = createApp(env)
const origin = env.CLIENT_ORIGIN
const issued = z.object({ project: z.object({ id: z.string() }), apiKey: z.string().min(1) })
const receipt = z.object({
  issueId: z.string(),
  occurrenceId: z.string(),
  occurrenceCount: z.number(),
  status: z.string(),
})

test('MVP walkthrough through public HTTP routes with two independent users', async () => {
  const credentials = { email: 'owner@example.com', password: 'local acceptance test passphrase' }
  await request(app).post('/api/auth/register').set('Origin', origin)
    .send({ name: 'Owner', ...credentials }).expect(201)

  // Start with a fresh cookie jar so the registration cookie cannot satisfy login.
  const owner = request.agent(app)
  await owner.post('/api/auth/login').set('Origin', origin).send(credentials).expect(200)
  const creation = await owner.post('/api/projects').set('Origin', origin)
    .send({ name: 'Acceptance' }).expect(201)
  const { project, apiKey } = issued.parse(creation.body)
  const base = '/api/projects/' + project.id
  const payload = {
    service: 'payment-service', severity: 'high', message: 'Database connection timeout',
    stackTrace: 'Error: Database connection timeout', metadata: { environment: 'test' },
  }
  function send(key: string) {
    return request(app).post('/api/ingest').set('X-API-Key', key).send(payload)
  }

  const first = receipt.parse((await send(apiKey).expect(201)).body)
  expect(first.occurrenceCount).toBe(1)
  const ids = [first.occurrenceId]
  for (let i = 0; i < 10; i++) {
    const next = receipt.parse((await send(apiKey).expect(201)).body)
    expect(next.issueId).toBe(first.issueId)
    expect(next.occurrenceCount).toBe(i + 2)
    ids.push(next.occurrenceId)
  }

  const list = await owner.get(base + '/issues').expect(200)
  expect(list.body.pagination.total).toBe(1)
  expect(list.body.issues[0]).toMatchObject({ id: first.issueId, occurrenceCount: 11, status: 'open' })
  const path = base + '/issues/' + first.issueId
  const history = await owner.get(path + '/occurrences').expect(200)
  const rows = z.array(z.object({ id: z.string(), stackTrace: z.string() })).parse(history.body.occurrences)
  expect(new Set(rows.map(row => row.id))).toEqual(new Set(ids))
  expect(new Set(ids).size).toBe(11)
  expect(rows.every(row => row.stackTrace === payload.stackTrace)).toBe(true)

  const resolved = await owner.patch(path + '/status').set('Origin', origin)
    .send({ status: 'resolved' }).expect(200)
  expect(resolved.body.issue.status).toBe('resolved')
  const reopened = receipt.parse((await send(apiKey).expect(201)).body)
  expect(reopened).toMatchObject({ issueId: first.issueId, occurrenceCount: 12, status: 'open' })
  const details = await owner.get(path).expect(200)
  expect(details.body.issue).toMatchObject({ status: 'open', occurrenceCount: 12 })
  const summary = await owner.get(base + '/dashboard').expect(200)
  expect(summary.body).toMatchObject({ totalIssues: 1, totalOccurrences: 12, statusCounts: { open: 1 } })

  const other = request.agent(app)
  await other.post('/api/auth/register').set('Origin', origin)
    .send({ ...credentials, name: 'Other', email: 'other@example.com' }).expect(201)
  await other.get('/api/projects').expect(200, { projects: [] })
  for (const url of [base, base + '/dashboard', base + '/issues', path, path + '/occurrences']) {
    await other.get(url).expect(404)
  }
  await other.patch(path + '/status').set('Origin', origin).send({ status: 'ignored' }).expect(404)
  await other.post(base + '/rotate-key').set('Origin', origin).expect(404)
  const rotated = await owner.post(base + '/rotate-key').set('Origin', origin).expect(200)
  await send(apiKey).expect(401)
  await send(issued.parse(rotated.body).apiKey).expect(201)
})

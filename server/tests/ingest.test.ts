import './database.js'
import { mongo, Types } from 'mongoose'
import request from 'supertest'
import { expect, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { parseEnv } from '../src/env.js'
import { Issue } from '../src/ingest/issue.model.js'
import { Occurrence } from '../src/ingest/occurrence.model.js'
import * as projects from '../src/projects/service.js'

const env = parseEnv({ NODE_ENV: 'test' })
const app = createApp(env)
const path = '/api/ingest'
const payload = {
  message: 'Database connection timeout',
  service: 'payment-service',
  severity: 'high',
  stackTrace: 'Error: Database connection timeout',
  metadata: { environment: 'development' },
}

async function setup() {
  const ownerId = new Types.ObjectId().toString()
  return projects.create(ownerId, 'Payments')
}

function post(key: string) {
  return request(app).post(path).set('X-API-Key', key)
}

test('creates one issue and a separate occurrence using server time', async () => {
  const { project, apiKey } = await setup()
  const before = Date.now()
  const response = await post(apiKey).send(payload).expect(201)
  const issue = await Issue.findOne({ projectId: project.id }).orFail()
  const occurrence = await Occurrence.findOne({ issueId: issue._id }).orFail()
  expect(response.body).toEqual({
    issueId: issue.id, occurrenceId: occurrence.id, occurrenceCount: 1, status: 'open',
  })
  expect(issue.message).toBe(payload.message)
  expect(issue.service).toBe(payload.service)
  expect(issue.severity).toBe('high')
  expect(issue.createdAt).toBeInstanceOf(Date)
  expect(issue.updatedAt).toBeInstanceOf(Date)
  expect(occurrence.occurredAt.getTime()).toBeGreaterThanOrEqual(before)
  expect(issue.firstSeen).toEqual(occurrence.occurredAt)
  expect(issue.lastSeen).toEqual(occurrence.occurredAt)
  expect(occurrence.metadata?.get('environment')).toBe('development')
  expect(occurrence.stackTrace).toBe(payload.stackTrace)
})

test('rejects invalid input, sensitive metadata, project overrides and oversized bodies', async () => {
  const { project, apiKey } = await setup()
  const count = await Occurrence.countDocuments()
  for (const patch of [
    { message: '  ' }, { severity: 'urgent' }, { service: 5 }, { projectId: project.id },
    { metadata: { password: 'example' } }, { metadata: { region: { nested: true } } },
    { metadata: { '$set': 'x' } }, { metadata: { environment: 'x'.repeat(101) } },
    { stackTrace: 'x'.repeat(16001) }, { occurredAt: '2020-01-01' },
  ]) {
    await post(apiKey).send({ ...payload, ...patch }).expect(400)
  }
  await post(apiKey).type('json').send('{').expect(400)
  await post(apiKey).type('text').send('text').expect(415)
  await post(apiKey).send({ message: 'x'.repeat(33000) }).expect(413)
  expect(await Issue.countDocuments({ projectId: project.id })).toBe(0)
  expect(await Occurrence.countDocuments()).toBe(count)
})

test('authenticates before parsing and rejects unknown, rotated and archived keys', async () => {
  const { project, apiKey } = await setup()
  await request(app).post(path).type('json').send('{').expect(401)
  await post('rl_' + 'A'.repeat(43)).send(payload).expect(401)
  const rotated = await projects.rotateKey(project.ownerId, project.id)
  if (!rotated) throw new Error('Expected a rotated project')
  await post(apiKey).send(payload).expect(401)
  await projects.archive(project.ownerId, project.id)
  await post(rotated.apiKey).send(payload).expect(401)
  expect(await Issue.countDocuments({ projectId: project.id })).toBe(0)
})

test('groups normalized repeats, separates services and isolates projects', async () => {
  const first = await setup()
  const second = await setup()
  const original = await post(first.apiKey).send(payload).expect(201)
  const repeat = await post(first.apiKey).send({
    service: ' PAYMENT-service ', message: 'database   connection timeout', severity: 'critical',
  }).expect(201)
  expect(repeat.body.issueId).toBe(original.body.issueId)
  expect(repeat.body.occurrenceCount).toBe(2)
  const issue = await Issue.findById(original.body.issueId).orFail()
  expect(issue.severity).toBe('critical')
  expect(await Occurrence.countDocuments({ issueId: issue.id })).toBe(2)
  const different = await post(first.apiKey).send({ ...payload, service: 'billing' }).expect(201)
  const isolated = await post(second.apiKey).send(payload).expect(201)
  expect(new Set([original.body.issueId, different.body.issueId, isolated.body.issueId]).size).toBe(3)
  expect(await Issue.countDocuments({ projectId: second.project.id })).toBe(1)
})

test.each([['resolved', 'open'], ['ignored', 'ignored']])(
  'recurrence changes %s to %s and increments the count', async (status, expected) => {
    const { apiKey } = await setup()
    const result = await post(apiKey).send(payload).expect(201)
    const id = result.body.issueId
    await Issue.updateOne({ _id: id }, { $set: { status } })
    const next = await post(apiKey).send(payload).expect(201)
    expect(next.body.status).toBe(expected)
    expect(next.body.occurrenceCount).toBe(2)
    expect((await Issue.findById(id).orFail()).status).toBe(expected)
  })

test('concurrent first submissions produce one issue and preserve every increment', async () => {
  const { project, apiKey } = await setup()
  const batch = Array.from({ length: 24 }, () =>
    post(apiKey).send({ ...payload, message: '$status' }).expect(201))
  const responses = await Promise.all(batch)
  expect(new Set(responses.map(r => r.body.occurrenceCount)).size).toBe(batch.length)
  const issues = await Issue.find({ projectId: project.id })
  expect(issues).toHaveLength(1)
  const issue = await Issue.findOne({ projectId: project.id }).orFail()
  expect(issue.message).toBe('$status')
  expect(issue.occurrenceCount).toBe(batch.length)
  const records = await Occurrence.find({ issueId: issue.id }).sort({ occurredAt: 1 })
  expect(records).toHaveLength(batch.length)
  expect(issue.firstSeen).toEqual(records.at(0)?.occurredAt)
  expect(issue.lastSeen).toEqual(records.at(-1)?.occurredAt)
})

test('occurrence failure returns a safe error and leaves the committed count', async () => {
  const { project, apiKey } = await setup()
  const insert = vi.spyOn(Occurrence, 'create').mockRejectedValueOnce(new Error('write failed'))
  try {
    await post(apiKey).send(payload).expect(500, { error: { message: 'Internal server error' } })
  } finally {
    insert.mockRestore()
  }
  const issue = await Issue.findOne({ projectId: project.id }).orFail()
  expect(issue.occurrenceCount).toBe(1)
  expect(await Occurrence.countDocuments({ issueId: issue.id })).toBe(0)
})

test('throttles repeated invalid keys by IP', async () => {
  const limited = createApp(env)
  for (let i = 0; i < 120; i++) {
    await request(limited).post(path).expect(401)
  }
  await request(limited).post(path).expect('Retry-After', /\d+/).expect(429)
})

test('a grouping index race retries once without upsert and counts the event once', async () => {
  const { apiKey } = await setup()
  const first = await post(apiKey).send(payload).expect(201)
  const conflict = new mongo.MongoServerError({
    message: 'duplicate grouping key', code: 11000, keyPattern: { projectId: 1, fingerprint: 1 },
  })
  const write = vi.spyOn(Issue.collection, 'findOneAndUpdate').mockRejectedValueOnce(conflict)
  try {
    const result = await post(apiKey).send(payload).expect(201)
    expect(result.body.issueId).toBe(first.body.issueId)
    expect(result.body.occurrenceCount).toBe(2)
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1]).toEqual([expect.anything(), expect.anything(), expect.objectContaining({ upsert: false })])
  } finally {
    write.mockRestore()
  }
  expect(await Occurrence.countDocuments({ issueId: first.body.issueId })).toBe(2)
})

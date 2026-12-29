import './database.js'
import { createHash, randomUUID } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { expect, test } from 'vitest'
import { z } from 'zod'
import { createApp } from '../src/app.js'
import { parseEnv } from '../src/env.js'
import { requireApiKey } from '../src/projects/api-key.js'
import { Project } from '../src/projects/project.model.js'

const env = parseEnv({ NODE_ENV: 'test' })
const origin = env.CLIENT_ORIGIN
const app = createApp(env)
const path = '/api/projects'
const publicProject = z.strictObject({
  id: z.string(), ownerId: z.string(), name: z.string(),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
})
const issued = z.strictObject({ project: publicProject, apiKey: z.string() })

// Exercise the middleware without exposing a new route on the real API.
const probe = express()
probe.get('/', requireApiKey, (_req, res) => res.json({ id: res.locals.projectId }))

function checkKey(key: string) {
  return request(probe).get('/').set('X-API-Key', key)
}

async function register() {
  const agent = request.agent(app)
  const result = await agent.post('/api/auth/register').set('Origin', origin).send({
    name: 'Owner', email: randomUUID() + '@example.com', password: 'test project passphrase',
  }).expect(201)
  const { id } = z.object({ id: z.string() }).parse(result.body.user)
  return { agent, id }
}

async function setup() {
  const { agent, id } = await register()
  const response = await agent.post(path).set('Origin', origin).send({ name: '  Web  ' })
    .expect('Cache-Control', 'no-store').expect(201)
  const { project, apiKey } = issued.parse(response.body)
  expect(project.ownerId).toBe(id)
  expect(project.name).toBe('Web')
  return { agent, project, apiKey, url: path + '/' + project.id }
}

test('owner can create, read, rename, list and archive without leaking credentials', async () => {
  const { agent, project, url, apiKey } = await setup()
  await agent.get(url).expect(200, { project })
  const result = await agent.patch(url).set('Origin', origin).send({ name: 'New' }).expect(200)
  const renamed = publicProject.parse(result.body.project)
  expect(renamed.name).toBe('New')
  expect(Object.keys(result.body)).toEqual(['project'])
  await agent.get(url).expect(200, { project: renamed })
  await agent.get(path).expect(200, { projects: [renamed] })
  await checkKey(apiKey).expect(200, { id: project.id })
  await agent.delete(url).set('Origin', origin).expect(204)
  await agent.get(path).expect(200, { projects: [] })
  await agent.get(url).expect(404)
  await agent.post(url + '/rotate-key').set('Origin', origin).expect(404)
  await checkKey(apiKey).expect(401)
  const stored = await Project.findById(project.id).select('+apiKeyHash').orFail()
  await stored.validate()
  expect(stored.archivedAt).toBeInstanceOf(Date)
  expect(stored.apiKeyHash === undefined).toBe(true)
})

test('only the digest persists and only the latest key authenticates', async () => {
  const { agent, project, url, apiKey } = await setup()
  expect(/^rl_[A-Za-z0-9_-]{43}$/.test(apiKey)).toBe(true)
  const stored = await Project.findById(project.id).select('+apiKeyHash').orFail()
  expect(stored.apiKeyHash === createHash('sha256').update(apiKey).digest('hex')).toBe(true)
  expect(JSON.stringify(stored).includes(apiKey)).toBe(false)
  expect((await Project.findById(project.id).orFail()).apiKeyHash === undefined).toBe(true)
  await checkKey(apiKey).expect(200, { id: project.id })
  await request(probe).get('/').expect(401)
  await checkKey('invalid').expect(401)
  const response = await agent.post(url + '/rotate-key').set('Origin', origin)
    .expect('Cache-Control', 'no-store').expect(200)
  const rotated = issued.parse(response.body)
  expect(rotated.apiKey !== apiKey).toBe(true)
  await checkKey(apiKey).expect(401)
  await checkKey(rotated.apiKey).expect(200, { id: project.id })
  await agent.get(url).expect(200, { project: rotated.project })
})

test('a second user cannot list, read, rename, rotate or delete another project', async () => {
  const { agent, project, url, apiKey } = await setup()
  const { agent: other } = await register()
  await other.get(path).expect(200, { projects: [] })
  await other.get(url).expect(404, { error: { message: 'Project not found' } })
  await other.patch(url).set('Origin', origin).send({ name: 'Other' }).expect(404)
  await other.post(url + '/rotate-key').set('Origin', origin).expect(404)
  await other.delete(url).set('Origin', origin).expect(404)
  await agent.get(url).expect(200, { project })
  await checkKey(apiKey).expect(200, { id: project.id })
})

test('an API key alone cannot manage projects', async () => {
  const { apiKey, url } = await setup()
  const client = request(app)
  for (const operation of [client.get(path), client.post(path), client.get(url),
    client.patch(url), client.delete(url), client.post(url + '/rotate-key')]) {
    await operation.set('Origin', origin).set('X-API-Key', apiKey).expect(401)
  }
})

test('rejects malformed IDs, empty names and client-controlled ownership or key fields', async () => {
  const { agent, url } = await setup()
  await agent.get(path + '/invalid').expect(400)
  await agent.get(path + '/000000000000000000000000').expect(404)
  await agent.post(path).set('Origin', origin).send({ name: ' ' }).expect(400)
  await agent.post(path).set('Origin', origin).send({ name: 'Web', ownerId: 'other' }).expect(400)
  await agent.patch(url).set('Origin', origin).send({ name: 'x'.repeat(101) }).expect(400)
  await agent.patch(url).set('Origin', origin).send({ name: 'Web', apiKeyHash: 'x' }).expect(400)
  await agent.post(url + '/rotate-key').set('Origin', origin).send({ apiKey: 'x' }).expect(400)
})

test('project mutations require the configured origin', async () => {
  const { agent, url } = await setup()
  await agent.patch(url).send({ name: 'New' }).expect(403)
  await agent.delete(url).set('Origin', 'https://other.example').expect(403)
  await agent.post(url + '/rotate-key').expect(403)
  await agent.options(url).set('Origin', origin)
    .expect('Access-Control-Allow-Methods', /PATCH,DELETE/).expect(204)
})

test('only the active project owner can generate bounded events through ingestion', async () => {
  const { agent, url, apiKey } = await setup()
  const path = url + '/test-errors'
  const {agent: other} = await register()
  const input = { type: 'repeat' }
  await request(app).post(path).set('Origin', origin).set('X-API-Key',apiKey).send(input).expect(401)
  await other.post(path).set('Origin',origin).send(input).expect(404)
  await agent.post(path).send(input).expect(403)
  await agent.post(path).set('Origin',origin).send({...input, count: 100}).expect(400)
  const result = await agent.post(path).set('Origin',origin).send(input).expect(201)
  expect(result.body.occurrenceCount).toBe(10)
  const history = await agent.get(url+'/issues/'+result.body.issueId+'/occurrences').expect(200)
  expect(history.body.pagination.total).toBe(10)
  expect(history.body.occurrences[0].metadata.environment).toBe('test')
  await agent.delete(url).set('Origin', origin).expect(204)
  await agent.post(path).set('Origin',origin).send(input).expect(404)
})

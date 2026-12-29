import request from 'supertest'
import { expect, test } from 'vitest'
import { createApp } from '../src/app.js'
import { parseEnv } from '../src/env.js'

const app = createApp(parseEnv({ NODE_ENV: 'test' }))

test('reports API health without opening a database connection', async () => {
  await request(app).get('/api/health')
    .expect(200, { status: 'ok', database: 'disconnected' })
})

test('unknown routes return JSON', async () => {
  await request(app).get('/missing')
    .expect(404, { error: { message: 'Route not found' } })
})

test('malformed JSON returns a safe error', async () => {
  await request(app).post('/api/health').type('json').send('{')
    .expect(400, { error: { message: 'Invalid request' } })
})

test('invalid configuration identifies fields without printing values', () => {
  expect(() => parseEnv({ PORT: '65536', MONGODB_URI: 'invalid' }))
    .toThrow(/^Invalid environment variables: PORT, MONGODB_URI\. See server\/\.env\.example\.$/)
})

test('production requires an explicit signing key and HTTPS origin', () => {
  const production = { NODE_ENV: 'production', CLIENT_ORIGIN: 'https://app.example.com' }
  expect(() => parseEnv(production)).toThrow(/JWT_SECRET/)
  expect(() => parseEnv({ ...production, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/)
  expect(() => parseEnv({ NODE_ENV: 'production', JWT_SECRET: parseEnv({}).JWT_SECRET }))
    .toThrow(/CLIENT_ORIGIN/)
})

test('database outages leave logout available', async () => {
  await request(app).get('/api/auth/me').expect(503)
  await request(app).post('/api/auth/logout').set('Origin', 'http://localhost:5173').expect(204)
})

test('explicit local origins work and reject paths', () => {
  for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
    expect(parseEnv({ CLIENT_ORIGIN: origin }).CLIENT_ORIGIN).toBe(origin)
    expect(() => parseEnv({ CLIENT_ORIGIN: origin + '/path' })).toThrow(/CLIENT_ORIGIN/)
  }
})

import './database.js'
import { SignJWT } from 'jose'
import mongoose from 'mongoose'
import request from 'supertest'
import { expect, test } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { parseEnv } from '../src/env.js'

const env = parseEnv({ NODE_ENV: 'test' })
const app = createApp(env)
const origin = env.CLIENT_ORIGIN
const credentials = { email: 'sam@example.com', password: 'a long test passphrase' }
const registration = { ...credentials, name: 'Sam' }

function post(path: string) {
  return request(app).post('/api/auth/' + path).set('Origin', origin)
}

test('registration normalizes email, stores a hash and starts a private session', async () => {
  const agent = request.agent(app)
  const result = await agent.post('/api/auth/register').set('Origin', origin)
    .send({ ...registration, email: '  SAM@example.com ' }).expect(201)
  const stored = await User.findOne({ email: credentials.email }).select('+passwordHash').orFail()
  expect(stored.passwordHash.startsWith('$argon2id$')).toBe(true)
  expect(stored.createdAt).toBeInstanceOf(Date)
  expect(stored.updatedAt).toBeInstanceOf(Date)
  expect(result.body).toEqual({ user: { id: stored.id, email: credentials.email, name: 'Sam' } })
  const cookie = String(result.headers['set-cookie'])
  for (const flag of ['HttpOnly', 'SameSite=Strict', 'Max-Age=900', 'Path=/']) {
    expect(cookie.includes(flag)).toBe(true)
  }
  await agent.get('/api/auth/me').expect(200, result.body)
})

test('concurrent normalized duplicates produce one account', async () => {
  const results = await Promise.all(['other@example.com', ' OTHER@example.com '].map(email =>
    post('register').send({ ...registration, email })))
  expect(results.map(result => result.status).sort()).toEqual([201, 409])
  expect(await User.countDocuments({ email: 'other@example.com' })).toBe(1)
})

test('login restores access and logout clears the session cookie', async () => {
  const account = { ...registration, email: 'login@example.com' }
  const created = await post('register').send(account).expect(201)
  const agent = request.agent(app)
  await agent.post('/api/auth/login').set('Origin', origin)
    .send({ ...credentials, email: ' LOGIN@example.com ' }).expect(200, created.body)
  await agent.get('/api/auth/me').expect(200, created.body)
  await agent.post('/api/auth/logout').set('Origin', origin).expect(204)
  await agent.get('/api/auth/me').expect(401)
  await agent.post('/api/auth/logout').set('Origin', origin).expect(204)
})

test('invalid credentials give the same response for known and unknown users', async () => {
  await post('register').send({ ...registration, email: 'known@example.com' }).expect(201)
  for (const email of ['known@example.com', 'unknown@example.com']) {
    await post('login').send({ email, password: 'wrong' })
      .expect(401, { error: { message: 'Invalid email or password' } })
  }
})

test('rejects malformed input and unexpected fields', async () => {
  await post('register').send({ ...registration, password: 'short' }).expect(400)
  await post('register').send({ ...registration, role: 'admin' }).expect(400)
  await post('login').send({ ...credentials, email: 'invalid' }).expect(400)
})

test('protected access requires a valid, unexpired token for an existing user', async () => {
  await request(app).get('/api/auth/me').expect(401)
  const key = new TextEncoder().encode(env.JWT_SECRET)
  const email = 'expiry@example.com'
  await post('register').send({ ...registration, email }).expect(201)
  const user = await User.findOne({ email }).orFail()
  const id = user._id.toString()
  async function access(subject: string, expiry: number, signingKey = key) {
    const token = await new SignJWT().setProtectedHeader({ alg: 'HS256' })
      .setIssuer('noesis').setAudience('noesis-api').setSubject(subject)
      .setIssuedAt().setExpirationTime(expiry).sign(signingKey)
    const response = await request(app).get('/api/auth/me').set('Cookie', 'noesis=' + token)
    return response.status
  }
  const now = Math.floor(Date.now() / 1000)
  expect(await access(id, now + 60)).toBe(200)
  expect(await access(id, now - 1)).toBe(401)
  expect(await access(id, now + 60, crypto.getRandomValues(new Uint8Array(32)))).toBe(401)
  expect(await access(new mongoose.Types.ObjectId().toString(), now + 60)).toBe(401)
  await request(app).get('/api/auth/me').set('Cookie', 'noesis=malformed').expect(401)
})

test('rejects missing and foreign POST origins and allows the configured preflight', async () => {
  await request(app).post('/api/auth/logout').expect(403)
  await request(app).post('/api/auth/login').set('Origin', 'https://other.example').expect(403)
  await request(app).options('/api/auth/login').set('Origin', origin)
    .expect('Access-Control-Allow-Origin', origin)
    .expect('Access-Control-Allow-Credentials', 'true').expect(204)
})

test('production cookies require HTTPS and use the host prefix', async () => {
  const production = createApp(parseEnv({
    NODE_ENV: 'production', JWT_SECRET: env.JWT_SECRET, CLIENT_ORIGIN: 'https://app.example.com',
  }))
  const result = await request(production).post('/api/auth/register')
    .set('Origin', 'https://app.example.com')
    .send({ ...registration, email: 'production-flags@example.com' }).expect(201)
  const cookie = String(result.headers['set-cookie'])
  expect(cookie.startsWith('__Host-noesis=')).toBe(true)
  expect(cookie.includes('; Secure')).toBe(true)
  expect(cookie.includes('Domain=')).toBe(false)
})

test('registration and login share a per-IP limit', async () => {
  const limited = createApp(env)
  for (let i = 0; i < 20; i++) {
    await request(limited).post('/api/auth/login').set('Origin', origin).send({}).expect(400)
  }
  await request(limited).post('/api/auth/register').set('Origin', origin)
    .send(registration).expect('Retry-After', /\d+/).expect(429)
})

import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { chromium, type Browser } from 'playwright-core'
import { createApp } from '../src/app.js'
import { parseEnv } from '../src/env.js'

// Serve the production SPA and the actual API on a single isolated loopback origin.
const root = resolve(import.meta.dirname, '../../client/dist')
const dbPath = await mkdtemp(resolve(import.meta.dirname, '../.data-test-'))
const database = new MongoMemoryServer({
  instance: { dbPath, ip: '127.0.0.1' },
  binary: {
    systemBinary: process.env.MONGOMS_SYSTEM_BINARY ?? '/usr/bin/mongod',
    version: '7.0.30',
  },
})
const host = express()
const server = host.listen(0, '127.0.0.1')
let browser: Browser | undefined
try {
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No HTTP listener')
  const origin = 'http://localhost:' + address.port
  await database.start()
  await mongoose.connect(database.getUri('browser_test'))
  host.use(express.static(root))
  host.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(resolve(root, 'index.html')))
  host.use(createApp(parseEnv({ NODE_ENV: 'test', CLIENT_ORIGIN: origin })))
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN ?? '/usr/bin/google-chrome',
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  page.setDefaultTimeout(5000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  const heading = (name: string) => page.getByRole('heading', { name, exact: true }).waitFor()
  const shot = async (name: string) => {
    if (process.env.UI_SHOTS === 'yes')
      await page.screenshot({
        path: resolve(import.meta.dirname, '../.data/' + name + '.png'),
        fullPage: true,
      })
  }
  await page.goto(origin + '/projects')
  await heading('Welcome back')
  assert.equal(await page.title(), 'Noesis · Understand beyond the error.')
  await page.getByText('Noesis', { exact: true }).waitFor()
  await heading('Understand beyond the error.')
  await shot('login')
  await link('Create account').click()
  await page.getByLabel('Full name').fill('Alex Rivera')
  await page.getByLabel('Email address').fill('alex@example.com')
  await page.getByLabel('Password', { exact: true }).fill('sample browser test passphrase')
  await button('Create account').click()
  await button('Create project').click()
  await page.getByLabel('Project name').fill('Checkout API')
  await button('Create').click()
  await heading('Save your API key')
  await button('Done').click()
  await heading('Overview')
  await page.reload()
  await heading('Overview')
  console.log('Registration, protected routes, project creation and session restoration passed')
  await link('Test generator').click()
  async function generate(name: string) {
    await page.getByRole('button', { name: new RegExp(name) }).click()
    await link('View issue →').waitFor()
  }
  await generate('10 repeated errors')
  await page.getByText('Group now has 10 occurrences', { exact: false }).waitFor()
  await link('View issue →').click()
  await heading('Database connection timeout')
  const issueUrl = page.url()
  await button('Next page').click()
  await page.getByText(/Page 2 of 2/).waitFor()
  await button('Resolve').click()
  await button('Reopen').waitFor()
  await link('Test generator').click()
  await generate('Database timeout')
  await page.getByText(/Group now has 11 occurrences/).waitFor()
  await link('View issue →').click()
  await button('Resolve').waitFor()
  assert.equal(page.url(), issueUrl)
  console.log(
    'Ten grouped occurrences, history, resolution and same-issue automatic reopening passed',
  )
  await button('Ignore').click()
  await button('Reopen').click()
  await button('Ignore').waitFor()
  await link('Test generator').click()
  for (const name of [
    'Authentication failure',
    'External API failure',
    'Runtime error',
    'Random error',
  ]) {
    const done = page.waitForResponse((r) => r.url().endsWith('/test-errors') && r.status() === 201)
    await generate(name)
    await done
  }
  await link('Overview').click()
  await page.getByText('15', { exact: true }).waitFor()
  await page.locator('.recharts-area-curve').waitFor()
  assert.deepEqual(await page.locator('.stat strong').allTextContents(), ['4', '4', '0', '15'])
  if (process.env.UI_SHOTS === 'yes')
    await page.getByText('Test events recorded').waitFor({ state: 'hidden' })
  await shot('overview')
  await button('Dark mode').click()
  await button('Light mode').waitFor()
  if (process.env.UI_SHOTS === 'yes') await page.waitForTimeout(300)
  await shot('dark')
  await link('Issues').click()
  await page.getByLabel('Severity').selectOption('high')
  await page.getByLabel('Status', { exact: true }).selectOption('open')
  await page.getByLabel('Service', { exact: true }).fill('payment-service')
  await button('Events').click()
  const searched = page.waitForResponse(
    (r) => r.url().includes('search=Database') && r.status() === 200,
  )
  await page.getByLabel('Search issues').fill('Database')
  await page.getByText(/1 result/).waitFor()
  await searched
  await link('Database connection timeout').click()
  await heading('Database connection timeout')
  await shot('issue')
  await button('Light mode').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('detail')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button('Open menu').click()
  await link('Overview').click()
  await heading('Overview')
  await shot('mobile')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.setViewportSize({ width: 1440, height: 940 })
  await link('Settings').click()
  await button('Rotate key').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Rotate key' }).click()
  await heading('Save your API key')
  await button('Done').click()
  await button('Rename').click()
  await page.getByLabel('Project name').fill('Renamed')
  await button('Rename').last().click()
  await page.getByText('Renamed', { exact: true }).first().waitFor()
  await button('Sign out').click()
  await heading('Welcome back')
  await page.getByLabel('Email address').fill('alex@example.com')
  await page.getByLabel('Password', { exact: true }).fill('sample browser test passphrase')
  await button('Sign in').click()
  await page.waitForURL('**/overview')
  await link('Projects').click()
  await button('Create project').click()
  await page.getByLabel('Project name').fill('Second project')
  await button('Create').click()
  await button('Done').click()
  await heading('Overview')
  await page.getByText('No issues recorded').waitFor()
  await page.getByLabel('Select project').selectOption({ label: 'Renamed' })
  await page.getByText('15', { exact: true }).waitFor()
  await link('Projects').click()
  await button('Delete').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await link('Second project').waitFor({ state: 'hidden' })
  await button('Delete').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await heading('Create your first project')
  assert.deepEqual(errors, [])
  console.log(
    'All presets, dashboard totals, search, mobile navigation, key rotation, rename, logout, login and deletion passed',
  )
} finally {
  await browser?.close()
  server.close()
  await mongoose.disconnect()
  await database.stop({ doCleanup: true, force: true })
}

import { expect, test } from 'vitest'
import { fingerprint } from '../src/ingest/fingerprint.js'

test('fingerprints normalize case and whitespace consistently', () => {
  const digest = fingerprint(' Payment  Service ', ' DATABASE\nconnection\ttimeout ')
  expect(digest).toMatch(/^[0-9a-f]{64}$/)
  expect(digest).toBe(fingerprint('payment service', 'database connection timeout'))
})

test('field boundaries, punctuation and numbers are significant', () => {
  expect(fingerprint('a:b', 'c')).not.toBe(fingerprint('a', 'b:c'))
  expect(fingerprint('api', '404')).not.toBe(fingerprint('api', '500'))
  expect(fingerprint('api', 'fail')).not.toBe(fingerprint('api', 'fail!'))
})

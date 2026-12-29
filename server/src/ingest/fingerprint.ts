import { createHash } from 'node:crypto'

function normalize(value: string) {
  return value.trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function fingerprint(service: string, message: string): string {
  const pair = [normalize(service), normalize(message)]
  return createHash('sha256').update(JSON.stringify(pair)).digest('hex')
}

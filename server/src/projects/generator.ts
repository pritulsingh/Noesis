import { randomInt } from 'node:crypto'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { ingest } from '../ingest/service.js'
import { payloadSchema } from '../ingest/validation.js'
import { projectParams } from './validation.js'

const examples = {
  database: {
    message: 'Database connection timeout',
    service: 'payment-service',
    severity: 'high',
    frame: 'connect (db.ts:42:9)',
  },
  auth: {
    message: 'Authentication failed: invalid session',
    service: 'auth-service',
    severity: 'medium',
    frame: 'verifySession (session.ts:18:5)',
  },
  external: {
    message: 'External API returned 503',
    service: 'gateway',
    severity: 'low',
    frame: 'request (gateway.ts:75:11)',
  },
  runtime: {
    message: "Cannot read properties of undefined (reading 'id')",
    service: 'web',
    severity: 'critical',
    frame: 'renderProfile (profile.tsx:31:8)',
  },
}

const input = z.strictObject({
  type: z.enum(['database', 'auth', 'external', 'runtime', 'random', 'repeat']),
})

export async function generate(req: Request, res: Response) {
  const { projectId } = projectParams.parse(req.params)
  const { type } = input.parse(req.body)
  const preset = type === 'repeat' ? 'database' : type
  const options = Object.values(examples)
  const example = preset === 'random' ? options[randomInt(options.length)] : examples[preset]
  if (!example) throw new Error('Missing test preset')

  const payload = payloadSchema.parse({
    message: example.message,
    service: example.service,
    severity: example.severity,
    stackTrace:
      'Error: ' +
      example.message +
      '\n    at ' +
      example.frame +
      '\n    at runTest (generator.ts:12:3)',
    metadata: { environment: 'test', release: 'noesis-generator' },
  })
  const generated = type === 'repeat' ? 10 : 1
  let result = await ingest(projectId, payload)
  for (let i = 1; i < generated; i++) result = await ingest(projectId, payload)
  res.status(201).json({ ...result, generated })
}

import type { Request, Response } from 'express'
import { ingest } from './service.js'
import { payloadSchema } from './validation.js'

export async function ingestError(req: Request, res: Response<unknown, { projectId: string }>) {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: { message: 'Expected application/json' } })
  }
  const payload = payloadSchema.parse(req.body)
  const result = await ingest(res.locals.projectId, payload)
  return res.status(201).json(result)
}

import { createHash, randomBytes } from 'node:crypto'
import type { RequestHandler } from 'express'
import { z } from 'zod'
import { Project } from './project.model.js'

const keyFormat = z.string().regex(/^rl_[A-Za-z0-9_-]{43}$/)

function digest(key: string) {
  return createHash('sha256').update(key).digest('hex')
}

export function generateApiKey() {
  const apiKey = 'rl_' + randomBytes(32).toString('base64url')
  return { apiKey, apiKeyHash: digest(apiKey) }
}

// For project-scoped clients only. Management routes require a user session.
export const requireApiKey: RequestHandler = async (req, res, next) => {
  const key = keyFormat.safeParse(req.get('X-API-Key'))
  const project = key.success
    ? await Project.findOne({ apiKeyHash: digest(key.data), archivedAt: null }).select('_id')
    : null
  if (!project) {
    res.status(401).json({ error: { message: 'Invalid API key' } })
    return
  }
  res.locals.projectId = project._id.toString()
  next()
}

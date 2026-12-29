import { json, Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { requireDatabase } from '../middleware.js'
import { requireApiKey } from '../projects/api-key.js'
import { ingestError } from './controller.js'

export function ingestRoutes() {
  const router = Router()
  const limit = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { message: 'Too many ingestion requests' } },
  })
  router.post('/', limit, requireDatabase, requireApiKey, json({ limit: '32kb' }), ingestError)
  return router
}

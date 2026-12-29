import express, { type NextFunction, type Request, type Response } from 'express'
import mongoose from 'mongoose'
import { ZodError } from 'zod'
import { authRoutes } from './auth/routes.js'
import { createSession } from './auth/session.js'
import { browserAccess, requireDatabase } from './middleware.js'
import { projectRoutes } from './projects/routes.js'
import { ingestRoutes } from './ingest/routes.js'
import type { Env } from './env.js'

export function createApp(env: Env) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api/ingest', ingestRoutes())
  app.use(express.json({ limit: '16kb' }))
  const session = createSession(env)
  const browser = browserAccess(env)
  app.use('/api/auth', browser, authRoutes(session))
  app.use('/api/projects', browser, requireDatabase, session.requireUser, projectRoutes)

  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({
      status: 'ok',
      database: mongoose.STATES[mongoose.connection.readyState],
    })
  })

  app.use((_req, res) => {
    res.status(404).json({ error: { message: 'Route not found' } })
  })

  // Express recognizes error middleware by its four parameters.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error)

    if (error instanceof ZodError) {
      res.status(400).json({ error: { message: 'Invalid request' } })
      return
    }

    if (error instanceof Error && 'status' in error &&
        typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
      res.status(error.status).json({ error: { message: 'Invalid request' } })
      return
    }

    res.status(500).json({ error: { message: 'Internal server error' } })
  })

  return app
}

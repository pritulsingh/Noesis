import cors from 'cors'
import { Router, type RequestHandler } from 'express'
import mongoose from 'mongoose'
import type { Env } from './env.js'

export function browserAccess(env: Env) {
  const router = Router()
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.get('Origin')
    if ((origin !== undefined || !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) && origin !== env.CLIENT_ORIGIN) {
      return res.status(403).json({ error: { message: 'Origin denied' } })
    }
    next()
  })
  router.use(cors({
    origin: env.CLIENT_ORIGIN, credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type'],
  }))
  return router
}

export const requireDatabase: RequestHandler = (_req, res, next) => {
  if (mongoose.connection.readyState !== mongoose.STATES.connected) {
    return res.status(503).json({ error: { message: 'Database unavailable' } })
  }
  next()
}

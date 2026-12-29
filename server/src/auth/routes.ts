import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { requireDatabase } from '../middleware.js'
import { authControllers } from './controllers.js'
import type { Session } from './session.js'

export function authRoutes(session: Session) {
  const router = Router()
  const controller = authControllers(session)
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { message: 'Too many attempts. Try again later.' } },
  })

  router.post('/logout', controller.logout)
  router.use(requireDatabase)
  router.post('/register', limit, controller.register)
  router.post('/login', limit, controller.login)
  router.get('/me', session.requireUser, controller.me)
  return router
}

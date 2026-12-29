import { rateLimit } from 'express-rate-limit'
import { generate } from '../projects/generator.js'
import { Router } from 'express'
import * as controller from './controllers.js'

export const issueRoutes = Router({ mergeParams: true })

issueRoutes.use(controller.requireOwner)
issueRoutes.get('/dashboard', controller.summary)
issueRoutes.get('/issues', controller.list)
issueRoutes.get('/issues/:issueId', controller.details)
issueRoutes.patch('/issues/:issueId/status', controller.status)
issueRoutes.get('/issues/:issueId/occurrences', controller.occurrences)

issueRoutes.post(
  '/test-errors',
  rateLimit({
    windowMs: 60000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { message: 'Too many test requests. Try again in a minute.' } },
  }),
  generate,
)

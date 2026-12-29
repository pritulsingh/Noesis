import { issueRoutes } from '../issues/routes.js'
import { Router } from 'express'
import * as controller from './controllers.js'

export const projectRoutes = Router()

projectRoutes.get('/', controller.list)
projectRoutes.post('/', controller.create)
projectRoutes.get('/:projectId', controller.get)
projectRoutes.patch('/:projectId', controller.rename)
projectRoutes.delete('/:projectId', controller.archive)
projectRoutes.post('/:projectId/rotate-key', controller.rotateKey)
projectRoutes.use('/:projectId', issueRoutes)

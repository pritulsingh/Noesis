import type { Request, Response } from 'express'
import type { AuthLocals } from '../auth/session.js'
import * as service from './service.js'
import { emptyInput, projectInput, projectParams } from './validation.js'

type ProjectResponse = Response<unknown, AuthLocals>

function notFound(res: ProjectResponse) {
  return res.status(404).json({ error: { message: 'Project not found' } })
}

export async function list(_req: Request, res: ProjectResponse) {
  const projects = await service.list(res.locals.user.id)
  res.json({ projects })
}

export async function create(req: Request, res: ProjectResponse) {
  const { name } = projectInput.parse(req.body)
  const result = await service.create(res.locals.user.id, name)
  res.status(201).json(result)
}

export async function get(req: Request, res: ProjectResponse) {
  const { projectId } = projectParams.parse(req.params)
  const project = await service.get(res.locals.user.id, projectId)
  if (!project) return notFound(res)
  return res.json({ project })
}

export async function rename(req: Request, res: ProjectResponse) {
  const { projectId } = projectParams.parse(req.params)
  const { name } = projectInput.parse(req.body)
  const project = await service.rename(res.locals.user.id, projectId, name)
  if (!project) return notFound(res)
  return res.json({ project })
}

export async function archive(req: Request, res: ProjectResponse) {
  const { projectId } = projectParams.parse(req.params)
  emptyInput.parse(req.body)
  const archived = await service.archive(res.locals.user.id, projectId)
  if (!archived) return notFound(res)
  return res.status(204).end()
}

export async function rotateKey(req: Request, res: ProjectResponse) {
  const { projectId } = projectParams.parse(req.params)
  emptyInput.parse(req.body)
  const result = await service.rotateKey(res.locals.user.id, projectId)
  if (!result) return notFound(res)
  return res.json(result)
}

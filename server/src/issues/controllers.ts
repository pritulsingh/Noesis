import type { NextFunction, Request, Response } from 'express'
import type { AuthLocals } from '../auth/session.js'
import { get } from '../projects/service.js'
import { projectParams } from '../projects/validation.js'
import { dashboard } from './dashboard.js'
import * as service from './service.js'
import { issueParams, issueQuery, noQuery, pageQuery, statusInput } from './validation.js'

type OwnerResponse = Response<unknown, AuthLocals>

// The parent archive flag controls access to the entire history, including occurrences.
export async function requireOwner(req: Request, res: OwnerResponse, next: NextFunction) {
  const { projectId } = projectParams.parse(req.params)
  if (!await get(res.locals.user.id, projectId)) {
    return res.status(404).json({ error: { message: 'Project not found' } })
  }
  next()
}

function sendIssueResult(res: Response, result: object | null) {
  if (!result) return res.status(404).json({ error: { message: 'Issue not found' } })
  return res.json(result)
}

export async function summary(req: Request, res: Response) {
  noQuery.parse(req.query)
  const { projectId } = projectParams.parse(req.params)
  res.json(await dashboard(projectId))
}

export async function list(req: Request, res: Response) {
  const { projectId } = projectParams.parse(req.params)
  res.json(await service.list(projectId, issueQuery.parse(req.query)))
}

export async function details(req: Request, res: Response) {
  noQuery.parse(req.query)
  const { projectId, issueId } = issueParams.parse(req.params)
  sendIssueResult(res, await service.details(projectId, issueId))
}

export async function occurrences(req: Request, res: Response) {
  const { projectId, issueId } = issueParams.parse(req.params)
  sendIssueResult(res, await service.occurrences(projectId, issueId, pageQuery.parse(req.query)))
}

export async function status(req: Request, res: Response) {
  noQuery.parse(req.query)
  const { projectId, issueId } = issueParams.parse(req.params)
  const { status } = statusInput.parse(req.body)
  sendIssueResult(res, await service.changeStatus(projectId, issueId, status))
}

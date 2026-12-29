import { Issue } from '../ingest/issue.model.js'
import { Occurrence } from '../ingest/occurrence.model.js'
import type { IssueStatus } from '../ingest/validation.js'
import { publicIssue, publicOccurrence } from './presentation.js'
import type { IssueQuery, PageQuery } from './validation.js'

export interface Pagination extends PageQuery {
  total: number
  totalPages: number
}

function pagination({ page, limit }: PageQuery, total: number): Pagination {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

function literalPattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function list(projectId: string, query: IssueQuery) {
  const { search, service, severity, status, page, limit, sortBy, order } = query
  const filter = {
    projectId,
    ...(severity && { severity }),
    ...(status && { status }),
    ...(service && { service: new RegExp('^' + literalPattern(service) + '$', 'i') }),
    ...(search && { message: new RegExp(literalPattern(search), 'i') }),
  }
  const direction = order === 'asc' ? 1 : -1
  const [rows, total] = await Promise.all([
    Issue.find(filter).sort({ [sortBy]: direction, _id: direction }).skip((page - 1) * limit).limit(limit),
    Issue.countDocuments(filter),
  ])
  return { issues: rows.map(publicIssue), pagination: pagination(query, total) }
}

async function history(issueId: string, { page, limit }: PageQuery) {
  const rows = await Occurrence.find({ issueId }).sort({ occurredAt: -1, _id: -1 })
    .skip((page - 1) * limit).limit(limit)
  return rows.map(publicOccurrence)
}

export async function details(projectId: string, issueId: string) {
  const issue = await Issue.findOne({ projectId, _id: issueId })
  if (!issue) return null
  const recentOccurrences = await history(issueId, { page: 1, limit: 5 })
  return { issue: publicIssue(issue), recentOccurrences }
}

export async function occurrences(projectId: string, issueId: string, query: PageQuery) {
  if (!await Issue.exists({ projectId, _id: issueId })) return null
  const [rows, total] = await Promise.all([
    history(issueId, query),
    Occurrence.countDocuments({ issueId }),
  ])
  return { occurrences: rows, pagination: pagination(query, total) }
}

export async function changeStatus(projectId: string, issueId: string, status: IssueStatus) {
  const issue = await Issue.findOneAndUpdate({ projectId, _id: issueId },
    { $set: { status } }, { returnDocument: 'after', runValidators: true })
  return issue && { issue: publicIssue(issue) }
}

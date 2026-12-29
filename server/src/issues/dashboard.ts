import { Types } from 'mongoose'
import { Issue } from '../ingest/issue.model.js'
import { Occurrence } from '../ingest/occurrence.model.js'
import type { IssueStatus, Severity } from '../ingest/validation.js'
import { publicIssue } from './presentation.js'

interface IssueGroup {
  _id: { status: IssueStatus, severity: Severity }
  count: number
}

interface DayGroup {
  _id: string | null
  count: number
}

const dayMs = 86_400_000

export async function dashboard(projectId: string, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const start = new Date(today - 6 * dayMs)
  // Mongoose does not cast IDs in aggregation pipelines.
  const match = { projectId: new Types.ObjectId(projectId) }
  const [groups, days, recent] = await Promise.all([
    Issue.aggregate<IssueGroup>([
      { $match: match },
      { $group: { _id: { status: '$status', severity: '$severity' }, count: { $sum: 1 } } },
    ]),
    Issue.aggregate<DayGroup>([
      { $match: match },
      // Group inside the join so even a high-volume issue returns at most eight buckets.
      { $lookup: {
        from: Occurrence.collection.name,
        localField: '_id',
        foreignField: 'issueId',
        pipeline: [
          { $match: { occurredAt: { $lte: now } } },
          { $group: {
            _id: { $cond: [
              { $gte: ['$occurredAt', start] },
              { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt', timezone: 'UTC' } },
              null,
            ] },
            count: { $sum: 1 },
          } },
        ],
        as: 'buckets',
      } },
      { $unwind: '$buckets' },
      { $group: { _id: '$buckets._id', count: { $sum: '$buckets.count' } } },
    ]),
    Issue.find(match).sort({ lastSeen: -1, _id: -1 }).limit(5),
  ])

  const statusCounts = { open: 0, resolved: 0, ignored: 0 }
  const severityDistribution = { low: 0, medium: 0, high: 0, critical: 0 }
  let totalIssues = 0
  for (const { _id, count } of groups) {
    totalIssues += count
    statusCounts[_id.status] += count
    severityDistribution[_id.severity] += count
  }

  const dailyActivity = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start.getTime() + index * dayMs).toISOString().slice(0, 10)
    return { date, count: days.find(day => day._id === date)?.count ?? 0 }
  })

  return {
    totalIssues,
    statusCounts,
    totalOccurrences: days.reduce((sum, day) => sum + day.count, 0),
    severityDistribution,
    recentIssues: recent.map(publicIssue),
    dailyActivity,
  }
}

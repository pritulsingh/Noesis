import type { InferSchemaType, Types } from 'mongoose'
import type { Issue } from '../ingest/issue.model.js'
import type { Occurrence } from '../ingest/occurrence.model.js'
import { metadataSchema } from '../ingest/validation.js'

type IssueRecord = InferSchemaType<typeof Issue.schema> & { _id: Types.ObjectId }
type OccurrenceRecord = InferSchemaType<typeof Occurrence.schema> & { _id: Types.ObjectId }

function redact(text: string) {
  return text
    .replace(/(?![\n\t])\p{Cc}/gu, '')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/rl_[\w-]{43}/g, '[redacted]')
    .replace(/(\b\w{1,32}:\/\/)[^\s/@]+@/g, '$1[redacted]@')
    .replace(/\b(?:bearer|basic)\s+[^\s,;]+/gi, '[redacted]')
    .replace(/\b(?:authorization|cookie|set-cookie|x-api-key|api[_-]?key|password|secret|[\w-]{0,50}token)["']?\s*[:=].*/gi, '[redacted]')
}

export function publicIssue(issue: IssueRecord) {
  return {
    id: issue._id.toString(),
    projectId: issue.projectId.toString(),
    fingerprint: issue.fingerprint,
    message: redact(issue.message),
    service: redact(issue.service),
    severity: issue.severity,
    status: issue.status,
    occurrenceCount: issue.occurrenceCount,
    firstSeen: issue.firstSeen,
    lastSeen: issue.lastSeen,
  }
}

export function publicOccurrence(record: OccurrenceRecord) {
  const metadata = record.metadata
    ? metadataSchema.safeParse(Object.fromEntries(record.metadata)).data
    : undefined
  return {
    id: record._id.toString(),
    occurredAt: record.occurredAt,
    stackTrace: record.stackTrace ? redact(record.stackTrace) : undefined,
    metadata: metadata
      ? Object.fromEntries(Object.entries(metadata).map(([key, value]) => [key, redact(value)]))
      : undefined,
  }
}

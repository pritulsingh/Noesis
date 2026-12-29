import { mongo, Types } from 'mongoose'
import { fingerprint } from './fingerprint.js'
import { Issue } from './issue.model.js'
import { Occurrence } from './occurrence.model.js'
import type { Payload } from './validation.js'

function isGroupingConflict(error: unknown) {
  if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) return false
  const pattern: unknown = error.keyPattern
  return typeof pattern === 'object' && pattern !== null &&
    'projectId' in pattern && 'fingerprint' in pattern
}

async function recordIssue(projectId: string, payload: Payload, occurredAt: Date) {
  await Issue.init()
  const filter = {
    projectId: new Types.ObjectId(projectId),
    fingerprint: fingerprint(payload.service, payload.message),
  }

  // MongoDB evaluates the pipeline against the current document under one write.
  // Wrap user text in $literal so strings beginning with "$" stay ordinary text.
  const update = [{ $set: {
    service: { $ifNull: ['$service', { $literal: payload.service }] },
    message: { $ifNull: ['$message', { $literal: payload.message }] },
    severity: payload.severity,
    status: { $cond: [{ $eq: ['$status', 'ignored'] }, 'ignored', 'open'] },
    occurrenceCount: { $add: [{ $ifNull: ['$occurrenceCount', 0] }, 1] },
    firstSeen: { $min: ['$firstSeen', occurredAt] },
    lastSeen: { $max: ['$lastSeen', occurredAt] },
    createdAt: { $ifNull: ['$createdAt', '$$NOW'] },
    updatedAt: '$$NOW',
  } }]

  function write(upsert: boolean) {
    return Issue.findOneAndUpdate(filter, update, {
      upsert, updatePipeline: true, timestamps: false, returnDocument: 'after',
    }).orFail()
  }

  try {
    return await write(true)
  } catch (error) {
    // A competing first insert won. The failed write did not increment anything.
    if (!isGroupingConflict(error)) throw error
    return write(false)
  }
}

export async function ingest(projectId: string, payload: Payload) {
  const occurredAt = new Date()
  const issue = await recordIssue(projectId, payload, occurredAt)
  const occurrence = await Occurrence.create({
    issueId: issue._id,
    occurredAt,
    stackTrace: payload.stackTrace,
    metadata: payload.metadata,
  })
  return {
    issueId: issue._id.toString(),
    occurrenceId: occurrence._id.toString(),
    occurrenceCount: issue.occurrenceCount,
    status: issue.status,
  }
}

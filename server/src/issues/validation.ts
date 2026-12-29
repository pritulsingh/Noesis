import { z } from 'zod'
import { severitySchema, statusSchema } from '../ingest/validation.js'
import { projectParams } from '../projects/validation.js'

export const issueParams = projectParams.extend({ issueId: projectParams.shape.projectId })
export const statusInput = z.strictObject({ status: statusSchema })
export const noQuery = z.strictObject({})

const positiveInteger = z.string().regex(/^[1-9]\d*$/).transform(Number)
export const pageQuery = z.strictObject({
  page: positiveInteger.pipe(z.int().max(1000000)).default(1),
  limit: positiveInteger.pipe(z.int().max(100)).default(20),
})

function queryText(maxLength: number) {
  return z.string().trim().min(1).max(maxLength).refine(value => !value.includes('\0')).optional()
}

export const issueQuery = pageQuery.extend({
  search: queryText(200),
  service: queryText(100),
  severity: severitySchema.optional(),
  status: statusSchema.optional(),
  sortBy: z.enum(['occurrenceCount', 'firstSeen', 'lastSeen']).default('lastSeen'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

export type PageQuery = z.infer<typeof pageQuery>
export type IssueQuery = z.infer<typeof issueQuery>

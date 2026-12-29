import { QueryClient } from '@tanstack/react-query'
import { z } from 'zod'

export const cache = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15000 },
    mutations: { retry: false, gcTime: 0 },
  },
})
export function signedOut() {
  cache.setQueryData(['session'], null)
  cache.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
  cache.getMutationCache().clear()
}
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const raw: unknown = response.status === 204 ? undefined : await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) signedOut()
    const error = z.object({ error: z.object({ message: z.string() }) }).safeParse(raw)
    throw new ApiError(
      response.status,
      error.data?.error.message ?? 'Unable to contact the API. Please retry.',
    )
  }
  const result = schema.safeParse(raw)
  if (!result.success) throw new Error('Unexpected server response.')
  return result.data
}

export const userResponse = z.object({
  user: z.object({ id: z.string(), email: z.string(), name: z.string() }),
})
export type User = z.infer<typeof userResponse>['user']
export const project = z.object({ id: z.string(), name: z.string(), createdAt: z.string() })
export type Project = z.infer<typeof project>
export const statuses = z.enum(['open', 'resolved', 'ignored'])
export const levels = z.enum(['critical', 'high', 'medium', 'low'])
export const issue = z.object({
  id: z.string(),
  message: z.string(),
  service: z.string(),
  severity: levels,
  status: statuses,
  fingerprint: z.string(),
  occurrenceCount: z.number(),
  firstSeen: z.string(),
  lastSeen: z.string(),
})
export type Issue = z.infer<typeof issue>
export const occurrence = z.object({
  id: z.string(),
  occurredAt: z.string(),
  stackTrace: z.string().optional(),
  metadata: z.record(z.string(), z.string()).optional(),
})
export const pagination = z.object({
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})
export const dashboard = z.object({
  totalIssues: z.number(),
  totalOccurrences: z.number(),
  statusCounts: z.record(statuses, z.number()),
  severityDistribution: z.record(levels, z.number()),
  recentIssues: issue.array(),
  dailyActivity: z.array(z.object({ date: z.string(), count: z.number() })),
})
export function refresh(id: string) {
  return cache.invalidateQueries({ queryKey: ['project', id] })
}

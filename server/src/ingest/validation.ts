import { z } from 'zod'

export const severitySchema = z.enum(['low', 'medium', 'high', 'critical'])
export const statusSchema = z.enum(['open', 'resolved', 'ignored'])
export type Severity = z.infer<typeof severitySchema>
export type IssueStatus = z.infer<typeof statusSchema>

function textField(maxLength: number) {
  return z.string().max(maxLength).trim().min(1)
    .refine(value => !/rl_[A-Za-z0-9_-]{43}/.test(value))
}

// Only retain short labels. Arbitrary nested objects and credential fields are rejected.
const label = textField(100).regex(/^[a-zA-Z0-9._:/-]+$/)
export const metadataSchema = z.strictObject({
  environment: label.optional(),
  release: label.optional(),
  region: label.optional(),
  requestId: label.optional(),
})

export const payloadSchema = z.strictObject({
  message: textField(1000),
  service: textField(100),
  severity: severitySchema,
  stackTrace: textField(16000).optional(),
  metadata: metadataSchema.optional(),
})

export type Payload = z.infer<typeof payloadSchema>

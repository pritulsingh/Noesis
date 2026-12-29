import { z } from 'zod'

export const projectParams = z.object({ projectId: z.string().regex(/^[a-f\d]{24}$/i) })
export const projectInput = z.strictObject({ name: z.string().trim().min(1).max(100) })
export const emptyInput = z.strictObject({}).optional()

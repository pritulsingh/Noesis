import { z } from 'zod'

export const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(128),
})

export const registerSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(100),
  password: z.string().min(15).max(128),
})

export type LoginInput = z.infer<typeof loginSchema>
export type RegisterInput = z.infer<typeof registerSchema>

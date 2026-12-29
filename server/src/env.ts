import { randomBytes } from 'node:crypto'
import { z } from 'zod'

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/[^/\s?#]+[^\s]*$/)
    .default('mongodb://127.0.0.1:27017/noesis'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_ORIGIN: z.url({ protocol: /^https?$/ }).refine(value => URL.canParse(value) && new URL(value).origin === value)
    .default('http://localhost:5173'),
  JWT_SECRET: z.string().trim().min(32),
}).refine(env => env.NODE_ENV !== 'production' || env.CLIENT_ORIGIN.startsWith('https://'),
  { path: ['CLIENT_ORIGIN'] })

export type Env = z.infer<typeof envSchema>

export function parseEnv(input: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse({
    ...input,
    JWT_SECRET: input.JWT_SECRET ?? (input.NODE_ENV === 'production'
      ? undefined
      : randomBytes(32).toString('hex')),
  })
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.'))
    throw new Error(`Invalid environment variables: ${fields.join(', ')}. See server/.env.example.`)
  }
  return result.data
}

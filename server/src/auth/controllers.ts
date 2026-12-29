import type { Request, Response } from 'express'
import * as service from './service.js'
import type { AuthLocals, Session } from './session.js'
import { loginSchema, registerSchema } from './validation.js'

export function authControllers(session: Session) {
  async function register(req: Request, res: Response) {
    const input = registerSchema.parse(req.body)
    const user = await service.register(input)
    if (!user) return res.status(409).json({ error: { message: 'Email already registered' } })
    await session.start(res, user.id)
    return res.status(201).json({ user })
  }

  async function login(req: Request, res: Response) {
    const input = loginSchema.parse(req.body)
    const user = await service.login(input)
    if (!user) return res.status(401).json({ error: { message: 'Invalid email or password' } })
    await session.start(res, user.id)
    return res.json({ user })
  }

  function logout(_req: Request, res: Response) {
    session.clear(res)
    res.status(204).end()
  }

  function me(_req: Request, res: Response<unknown, AuthLocals>) {
    res.json({ user: res.locals.user })
  }

  return { register, login, logout, me }
}

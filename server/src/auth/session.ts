import { parse } from 'cookie'
import type { CookieOptions, RequestHandler, Response } from 'express'
import { errors, jwtVerify, SignJWT } from 'jose'
import { z } from 'zod'
import type { Env } from '../env.js'
import { findUser, type PublicUser } from './service.js'

const lifetimeSeconds = 15 * 60
const issuer = 'noesis'
const audience = 'noesis-api'
const subject = z.string().regex(/^[a-f0-9]{24}$/)

export interface AuthLocals {
  user: PublicUser
}

export function createSession(env: Env) {
  const key = new TextEncoder().encode(env.JWT_SECRET)
  const secure = env.NODE_ENV === 'production'
  const name = secure ? '__Host-noesis' : 'noesis'
  const options: CookieOptions = { httpOnly: true, sameSite: 'strict', secure, path: '/' }

  async function start(res: Response, id: string) {
    const token = await new SignJWT()
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer).setAudience(audience).setSubject(id)
      .setIssuedAt().setExpirationTime(`${lifetimeSeconds}s`)
      .sign(key)
    res.cookie(name, token, { ...options, maxAge: lifetimeSeconds * 1000 })
  }

  function clear(res: Response) {
    res.clearCookie(name, options)
  }

  async function readSubject(token: string) {
    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'], issuer, audience, requiredClaims: ['exp', 'sub', 'iat'],
        maxTokenAge: lifetimeSeconds,
      })
      return subject.safeParse(payload.sub).data
    } catch (error) {
      if (error instanceof errors.JOSEError) return undefined
      throw error
    }
  }

  const requireUser: RequestHandler = async (req, res, next) => {
    const token = parse(req.headers.cookie ?? '')[name]
    const id = token && await readSubject(token)
    const user = id && await findUser(id)
    if (!user) {
      res.status(401).json({ error: { message: 'Authentication required' } })
      return
    }
    res.locals.user = user
    next()
  }

  return { start, clear, requireUser }
}

export type Session = ReturnType<typeof createSession>

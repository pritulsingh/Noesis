import type { Types } from 'mongoose'
import argon2 from 'argon2'
import { User } from './user.model.js'
import type { LoginInput, RegisterInput } from './validation.js'

export interface PublicUser {
  id: string
  name: string
  email: string
}

function publicUser(user: { _id: Types.ObjectId, name: string, email: string }): PublicUser {
  return { id: user._id.toString(), name: user.name, email: user.email }
}

function hashPassword(password: string) {
  return argon2.hash(password, {
    type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1,
  })
}

export async function register(input: RegisterInput): Promise<PublicUser | null> {
  // Wait for the unique index before accepting concurrent first registrations.
  await User.init()
  const passwordHash = await hashPassword(input.password)
  try {
    const user = await User.create({ name: input.name, email: input.email, passwordHash })
    return publicUser(user)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) return null
    throw error
  }
}

export async function login(input: LoginInput): Promise<PublicUser | null> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash')
  if (!user) {
    // Keep the cost of an unknown email comparable to a wrong password.
    await hashPassword(input.password)
    return null
  }
  const matches = await argon2.verify(user.passwordHash, input.password)
  return matches ? publicUser(user) : null
}

export async function findUser(id: string): Promise<PublicUser | null> {
  const user = await User.findById(id)
  return user ? publicUser(user) : null
}

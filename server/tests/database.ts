import { mkdtemp, rmdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { beforeAll, afterAll } from 'vitest'

let database: MongoMemoryServer

beforeAll(async () => {
  // A new loopback process owns this directory. Never read the application's URI.
  const dbPath = await mkdtemp(resolve(import.meta.dirname, '../.data-test-'))
  database = new MongoMemoryServer({
    instance: { dbPath, ip: '127.0.0.1' },
    binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY ?? '/usr/bin/mongod', version: '7.0.30' },
  })
  try {
    await database.start()
  } catch (error) {
    // A blocked listener can fail before the runner takes ownership of the empty directory.
    await rmdir(dbPath).catch(() => undefined)
    throw error
  }
  await mongoose.connect(database.getUri('noesis_test'))
}, 30000)

afterAll(async () => {
  await mongoose.disconnect()
  await database?.stop({ doCleanup: true, force: true })
}, 15000)

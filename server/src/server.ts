import { existsSync } from 'node:fs'
import mongoose from 'mongoose'
import { createApp } from './app.js'
import { parseEnv } from './env.js'

if (existsSync('.env')) process.loadEnvFile()
const env = parseEnv(process.env)

createApp(env).listen(env.PORT, () => {
  console.log(`API listening on port ${env.PORT}`)
})

mongoose.connection.on('connected', () => console.log('MongoDB connected'))
mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'))

// Keep liveness available even if the initial connection fails.
mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
  .catch(() => {
    console.error('MongoDB connection failed. Check MONGODB_URI and restart the API.')
  })

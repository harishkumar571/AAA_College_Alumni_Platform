import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/database.js'

const server = app.listen(env.PORT, () => {
  console.log(`API listening on port ${env.PORT}`)
})

let isShuttingDown = false

async function shutdown(signal) {
  if (isShuttingDown) return
  isShuttingDown = true
  console.log(`${signal} received; shutting down`)
  server.close(async () => {
    try {
      await prisma.$disconnect()
      process.exit(0)
    } catch {
      console.error('Error disconnecting from the database')
      process.exit(1)
    }
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

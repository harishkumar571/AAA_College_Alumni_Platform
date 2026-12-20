import readline from 'node:readline'
import { z } from 'zod'
import { prisma } from '../src/config/database.js'
import { hashPassword } from '../src/utils/password.js'

const bootstrapSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address').max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(10, 'Password must be at least 10 characters').max(72, 'Password must be at most 72 characters'),
})

function promptLine(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      resolve(answer)
    })
  })
}

function promptPassword(question) {
  if (!process.stdin.isTTY) {
    return promptLine(question)
  }

  return new Promise((resolve) => {
    process.stdout.write(question)
    const stdin = process.stdin
    const wasRaw = stdin.isRaw
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')

    let value = ''
    function onData(char) {
      if (char === '\r' || char === '\n' || char === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw))
        stdin.pause()
        stdin.removeListener('data', onData)
        process.stdout.write('\n')
        resolve(value)
      } else if (char === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw))
        process.stdout.write('\n')
        process.exit(130)
      } else if (char === '\u007f' || char === '\b') {
        if (value.length > 0) value = value.slice(0, -1)
      } else {
        value += char
      }
    }
    stdin.on('data', onData)
  })
}

async function run() {
  const existingAdminCount = await prisma.user.count({ where: { role: 'ADMIN' } })
  if (existingAdminCount > 0) {
    console.error('An administrator account already exists. Aborting without modifying any users.')
    process.exitCode = 1
    return
  }

  const name = process.env.BOOTSTRAP_ADMIN_NAME ?? (await promptLine('Administrator full name: '))
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL ?? (await promptLine('Administrator email: '))
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? (await promptPassword('Administrator password (min 10 chars): '))

  if (!process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    const confirmPassword = await promptPassword('Confirm password: ')
    if (password !== confirmPassword) {
      console.error('Passwords do not match.')
      process.exitCode = 1
      return
    }
  }

  const parsed = bootstrapSchema.safeParse({ name, email, password })
  if (!parsed.success) {
    console.error('Invalid input:', parsed.error.issues.map((issue) => issue.message).join('; '))
    process.exitCode = 1
    return
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, role: true },
  })
  if (existingUser) {
    console.error('An account with this email already exists. Aborting without modifying existing users.')
    process.exitCode = 1
    return
  }

  const admin = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: await hashPassword(parsed.data.password),
      role: 'ADMIN',
      canPublish: true,
      alumniVerified: false,
    },
    select: { id: true, email: true, name: true, role: true },
  })

  console.log(`Administrator account created: ${admin.email} (${admin.id})`)
}

try {
  await run()
} finally {
  await prisma.$disconnect()
}

import type { Session } from '@prisma/client'
import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { db } from './db'
import { origin, required } from './config'
import { localReturn, rateLimit } from './security'
import { syncAdmin } from './admin'

export const challengeSeconds = 15 * 60
export const sessionSeconds = 30 * 86400
const random = () => randomBytes(32).toString('base64url')
function digest(id: string, method: string, value: string) {
  return createHmac('sha256', required('AUTH_SECRET'))
    .update([id, method, value].join('.'))
    .digest('hex')
}

export async function issueChallenge(email: string, next: string, ip: string) {
  if (
    !(await rateLimit('signin/request/ip/' + ip, 30, challengeSeconds)) ||
    !(await rateLimit('signin/request/email/' + email, 8, challengeSeconds))
  )
    return null
  const id = randomUUID()
  const token = random()
  const code = randomInt(1000000).toString().padStart(6, '0')
  await db.signInChallenge.create({
    data: {
      id,
      email,
      next: localReturn(next),
      linkHash: digest(id, 'link', token),
      codeHash: digest(id, 'code', code),
      expiresAt: new Date(Date.now() + challengeSeconds * 1000),
    },
  })
  // The fragment stays in the browser until the customer submits the confirmation form.
  return { id, code, url: origin() + '/signin/confirm?id=' + id + '#' + token }
}

export function challengeState(row: { usedAt: Date | null; expiresAt: Date } | null) {
  if (!row) return 'invalid'
  if (row.usedAt) return 'used'
  if (row.expiresAt.getTime() <= Date.now()) return 'expired'
  return null
}

type Redemption =
  | { error: string; session?: never; next?: never }
  | { error?: never; session: Session; next: string }

export async function redeemChallenge(
  id: string,
  method: 'link' | 'code',
  value: string,
  ip: string,
): Promise<Redemption> {
  if (!(await rateLimit('signin/verify/ip/' + ip, 60, challengeSeconds)))
    return { error: 'limit' } as const
  const row = await db.signInChallenge.findUnique({ where: { id }, select: { email: true } })
  if (!row) return { error: 'invalid' } as const
  if (
    method === 'code' &&
    !(await rateLimit('signin/verify/email/' + row.email, 20, challengeSeconds))
  )
    return { error: 'limit' } as const
  return db.$transaction(async (tx) => {
    // Serialize link and code submissions across devices, including the final allowed guess.
    await tx.$queryRaw`SELECT id FROM "SignInChallenge" WHERE id = ${id} FOR UPDATE`
    const challenge = await tx.signInChallenge.findUnique({ where: { id } })
    const error = challengeState(challenge)
    if (error || !challenge) return { error: error || 'invalid' } as const
    if (method === 'code' && challenge.attempts >= 5) return { error: 'locked' } as const
    const matches = timingSafeEqual(
      Buffer.from(digest(id, method, value)),
      Buffer.from(method === 'link' ? challenge.linkHash : challenge.codeHash),
    )
    if (!matches) {
      if (method === 'link') return { error: 'invalid' } as const
      await tx.signInChallenge.update({ where: { id }, data: { attempts: { increment: 1 } } })
      return { error: challenge.attempts === 4 ? 'locked' : 'incorrect' } as const
    }
    const now = new Date()
    await tx.signInChallenge.update({ where: { id }, data: { usedAt: now } })
    const user = await tx.user.upsert({
      where: { email: challenge.email },
      update: { emailVerified: now },
      create: { email: challenge.email, emailVerified: now },
    })
    await syncAdmin(tx, user.id, user.email)
    const session = await tx.session.create({
      data: {
        userId: user.id,
        sessionToken: random(),
        expires: new Date(now.getTime() + sessionSeconds * 1000),
      },
    })
    return { session, next: localReturn(challenge.next) } as const
  })
}

import { randomUUID } from 'node:crypto'
import type { CoachAccessStatus } from '@prisma/client'
import { db, type Tx } from './db'
import { lock, userProducts } from './entitlements'
import { required, origin, mockMode } from './config'

export function coachDatabaseUrl() {
  const url = new URL(mockMode() ? origin() + '/demo/database' : required('COACH_DB_URL'))
  if (!mockMode() && url.protocol !== 'https:')
    throw new Error('Configure an HTTPS Coach Database URL')
  return url.href
}

async function recordState(tx: Tx, userId: string, status: CoachAccessStatus, actor?: string) {
  const revision = randomUUID()
  await tx.coachDatabaseAccess.upsert({
    where: { userId },
    create: { userId, status, revision },
    update: { status, revision },
  })
  const action = { pending: 'provision', active: 'account_created', to_remove: 'to_remove' }[status]
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, name: true },
  })
  const delivery = await tx.delivery.create({
    data: {
      target: 'coach-db-email',
      kind: action,
      payload: { userId, revision, status, ...user },
    },
  })
  await tx.auditLog.create({
    data: {
      action: 'coach-db.' + action,
      subject: userId,
      detail: JSON.stringify({ actor, revision, deliveryId: delivery.id }),
    },
  })
}

// Caller holds the effective entitlement lock for this user.
export async function syncCoachAccess(tx: Tx, userId: string, entitled: boolean, ended = false) {
  const access = await tx.coachDatabaseAccess.findUnique({ where: { userId } })
  if (entitled && (!access || access.status === 'to_remove'))
    await recordState(tx, userId, 'pending')
  if (!entitled && (access || ended) && access?.status !== 'to_remove')
    await recordState(tx, userId, 'to_remove')
}

export async function coachEntitled(tx: Tx, userId: string) {
  return (await userProducts(userId, tx)).some((p) => p.productKey === 'coach-db' && p.active)
}
export function lockCoachAccess(tx: Tx, userId: string) {
  return lock(tx, 'effective/' + userId + '/coach-db')
}

export function reconcileCoachAccess(userId: string) {
  return db.$transaction(async (tx) => {
    await lockCoachAccess(tx, userId)
    await syncCoachAccess(tx, userId, await coachEntitled(tx, userId))
  })
}

export async function confirmCoachAccess(
  actor: string,
  userId: string,
  revision: string,
  operation: string,
) {
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUniqueOrThrow({ where: { id: actor } })
    if (!admin.roles.includes('admin')) throw new Error('Administrator required')
    await lockCoachAccess(tx, userId)
    const access = await tx.coachDatabaseAccess.findUnique({ where: { userId } })
    if (!access || access.revision !== revision) return false
    const entitled = await coachEntitled(tx, userId)
    if (operation === 'created' && access.status === 'pending' && entitled) {
      await recordState(tx, userId, 'active', actor)
    } else if (operation === 'removed' && access.status === 'to_remove' && !entitled) {
      await tx.coachDatabaseAccess.delete({ where: { userId } })
      await tx.auditLog.create({
        data: {
          action: 'coach-db.account_removed',
          subject: userId,
          detail: JSON.stringify({ actor, revision }),
        },
      })
    } else return false
    return true
  })
}

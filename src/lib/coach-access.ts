import { effectiveRoles } from './admin'
import { randomUUID } from 'node:crypto'
import type { CoachAccessStatus } from '@prisma/client'
import { db, type Tx } from './db'
import { lock, userProducts } from './entitlements'
import { required, origin, mockMode, coachConnectorMode } from './config'

export function coachDatabaseUrl() {
  const url = new URL(mockMode() ? origin() + '/demo/database' : required('COACH_DB_URL'))
  if (!mockMode() && url.protocol !== 'https:')
    throw new Error('Configure an HTTPS Coach Database URL')
  return url.href
}

// All access transitions and their follow-up deliveries commit under the user's entitlement lock.
export async function recordCoachState(
  tx: Tx,
  userId: string,
  status: CoachAccessStatus,
  connectorMode: string,
  action: string,
  lastResult: string,
  options: {
    target?: 'coach-db-email' | 'coach-db-api'
    actor?: string
    invitationSentAt?: Date | null
  } = {},
) {
  const revision = randomUUID()
  const state = {
    status,
    revision,
    connectorMode,
    lastResult,
    invitationSentAt: options.invitationSentAt,
  }
  await tx.coachDatabaseAccess.upsert({
    where: { userId },
    create: { userId, ...state },
    update: state,
  })
  let deliveryId: string | undefined
  if (options.target) {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, name: true },
    })
    const delivery = await tx.delivery.create({
      data: {
        target: options.target,
        kind: action,
        payload: { userId, revision, status, ...user },
      },
    })
    deliveryId = delivery.id
  }
  await tx.auditLog.create({
    data: {
      action: 'coach-db.' + action,
      subject: userId,
      detail: JSON.stringify({ actor: options.actor, revision, deliveryId }),
    },
  })
}

export async function syncCoachAccess(tx: Tx, userId: string, entitled: boolean, ended = false) {
  const access = await tx.coachDatabaseAccess.findUnique({ where: { userId } })
  const mode = coachConnectorMode()
  if (access) {
    const granting = ['active', 'granting', 'pending'].includes(access.status)
    const unfinished = !['active', 'revoked'].includes(access.status)
    if (granting === entitled && !(unfinished && access.connectorMode !== mode)) return
  } else if (!entitled && !ended) return
  if (mode === 'invite-api') {
    const operation = entitled ? 'grant' : 'revoke'
    await recordCoachState(
      tx,
      userId,
      entitled ? 'granting' : 'revoking',
      mode,
      operation,
      'Queued for ' + operation,
      { target: 'coach-db-api', invitationSentAt: null },
    )
  } else {
    await recordCoachState(
      tx,
      userId,
      entitled ? 'pending' : 'to_remove',
      mode,
      entitled ? 'provision' : 'to_remove',
      entitled ? 'Invitation requested' : 'Removal requested',
      { target: 'coach-db-email', invitationSentAt: null },
    )
  }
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

export function canResendCoachInvitation(access: {
  connectorMode: string
  status: CoachAccessStatus
}) {
  return (
    coachConnectorMode() === 'invite-api' &&
    access.connectorMode === 'invite-api' &&
    (access.status === 'active' || access.status === 'pending')
  )
}

export async function confirmCoachAccess(
  actor: string,
  userId: string,
  revision: string,
  operation: string,
) {
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUniqueOrThrow({ where: { id: actor } })
    if (!effectiveRoles(admin).includes('admin')) throw new Error('Administrator required')
    await lockCoachAccess(tx, userId)
    const access = await tx.coachDatabaseAccess.findUnique({ where: { userId } })
    if (!access || access.revision !== revision) return false
    const entitled = await coachEntitled(tx, userId)
    if (operation === 'resend' && entitled && canResendCoachInvitation(access)) {
      await recordCoachState(
        tx,
        userId,
        access.status === 'active' ? 'active' : 'granting',
        'invite-api',
        'resend',
        'Resend requested',
        { actor, target: 'coach-db-api' },
      )
    } else if (operation === 'created' && access.status === 'pending' && entitled) {
      await recordCoachState(
        tx,
        userId,
        'active',
        access.connectorMode,
        'account_created',
        'Admin confirmed account creation',
        { actor, target: 'coach-db-email', invitationSentAt: null },
      )
    } else if (operation === 'removed' && access.status === 'to_remove' && !entitled) {
      if (access.connectorMode === 'invite-api') {
        await recordCoachState(
          tx,
          userId,
          'revoked',
          access.connectorMode,
          'account_removed',
          'Admin confirmed removal',
          { actor, invitationSentAt: null },
        )
        return true
      }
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

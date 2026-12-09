import { effectiveRoles } from './admin'
import type { Entitlement, Source } from '@prisma/client'
import { db, type Tx } from './db'
import { syncCoachAccess } from './coach-access'
import { enqueue } from './outbox'
import { products } from '../products.config'

export type Subject = { userId: string; orgId?: never } | { orgId: string; userId?: never }
export const subjectKey = (s: Subject) => (s.userId ? 'user:' + s.userId : 'org:' + s.orgId)
const sources: Source[] = ['stripe', 'apple', 'google', 'manual']
function validEnd(ends: (Date | null)[]) {
  return ends.length && ends.every((e) => e !== null)
    ? new Date(Math.max(...ends.map((e) => e!.getTime())))
    : null
}
export async function lock(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`
}
async function rowsFor(userId: string, tx: Tx) {
  return tx.entitlement.findMany({
    where: { OR: [{ userId }, { org: { memberships: { some: { userId } } } }] },
  })
}
function summarize(rows: Entitlement[], now = new Date()) {
  return [...new Set(rows.map((r) => r.productKey))].map((productKey) => {
    const all = rows.filter((r) => r.productKey === productKey)
    const live = all.filter((r) => r.active && (!r.expiresAt || r.expiresAt > now))
    return {
      productKey,
      active: live.length > 0,
      expiresAt: validEnd((live.length ? live : all).map((r) => r.expiresAt)),
      sources: [...new Set(live.map((r) => r.source))],
    }
  })
}
export async function userProducts(userId: string, tx: Tx = db) {
  return summarize(await rowsFor(userId, tx))
}
async function publishChange(tx: Tx, userId: string, productKey: string, active: boolean) {
  const kind = active ? 'entitlement.granted' : 'entitlement.revoked'
  await tx.auditLog.create({ data: { action: kind, subject: userId, detail: productKey } })
  if (productKey === 'coach-db') await syncCoachAccess(tx, userId, active, !active)
  await enqueue(tx, kind, {
    userId,
    productKey,
    connector: products.find((p) => p.key === productKey)?.connector || null,
  })
}
// Reserved for the operator/team-seat integration. Membership changes use the same app events.
export async function setMembership(tx: Tx, userId: string, orgId: string, member: boolean) {
  await lock(tx, 'membership/' + orgId)
  const affected = await tx.entitlement.findMany({
    where: { orgId },
    distinct: ['productKey'],
    orderBy: { productKey: 'asc' },
  })
  for (const { productKey } of affected) await lock(tx, 'effective/' + userId + '/' + productKey)
  const before = await userProducts(userId, tx)
  if (member)
    await tx.membership.upsert({
      where: { userId_orgId: { userId, orgId } },
      create: { userId, orgId },
      update: {},
    })
  else await tx.membership.deleteMany({ where: { userId, orgId } })
  const after = await userProducts(userId, tx)
  for (const { productKey } of affected) {
    const active = after.some((p) => p.productKey === productKey && p.active)
    if (active !== before.some((p) => p.productKey === productKey && p.active))
      await publishChange(tx, userId, productKey, active)
  }
}
export async function recompute(tx: Tx, subject: Subject, productKey: string) {
  if (products.find((product) => product.key === productKey)?.kind === 'coaching') return
  const key = subjectKey(subject)
  if (subject.orgId) await lock(tx, 'membership/' + subject.orgId)
  await lock(tx, key + '/' + productKey)
  const users = subject.userId
    ? [subject.userId]
    : (
        await tx.membership.findMany({
          where: { orgId: subject.orgId },
          orderBy: { userId: 'asc' },
        })
      ).map((m) => m.userId)
  const before = new Map<string, boolean>()
  for (const id of users) {
    await lock(tx, 'effective/' + id + '/' + productKey)
    before.set(
      id,
      (await rowsFor(id, tx)).some((r) => r.productKey === productKey && r.active),
    )
  }
  const subscriptions = await tx.subscription.findMany({ where: { ...subject, productKey } })
  const existing = await tx.entitlement.findMany({ where: { subject: key, productKey } })
  for (const source of sources) {
    const rows = subscriptions.filter((s) => s.source === source)
    if (!rows.length && !existing.some((r) => r.source === source)) continue
    const active = rows.filter((s) => {
      if (s.cancelAtPeriodEnd && s.currentPeriodEnd && s.currentPeriodEnd <= new Date())
        return false
      if (s.status === 'past_due')
        return (
          (productKey === 'coach-db' && source === 'stripe') ||
          process.env.PAST_DUE_ACCESS !== 'false'
        )
      return (
        ['active', 'trialing'].includes(s.status) &&
        (!s.currentPeriodEnd || s.currentPeriodEnd > new Date())
      )
    })
    const data = {
      active: !!active.length,
      expiresAt: validEnd(
        (active.length ? active : rows).map((s) =>
          s.status === 'past_due' && !s.cancelAtPeriodEnd && active.length
            ? null
            : s.currentPeriodEnd,
        ),
      ),
    }
    await tx.entitlement.upsert({
      where: { subject_productKey_source: { subject: key, productKey, source } },
      create: { ...subject, productKey, subject: key, source, ...data },
      update: data,
    })
  }
  for (const userId of users) {
    const active = (await userProducts(userId, tx)).some(
      (p) => p.productKey === productKey && p.active,
    )
    if (active !== before.get(userId)) await publishChange(tx, userId, productKey, active)
    else if (productKey === 'coach-db') await syncCoachAccess(tx, userId, active)
  }
}
// Stripe may deliver the final cancellation after the paid period closes.
export async function expireCoachAccess(limit = 100) {
  const due = await db.entitlement.findMany({
    where: { productKey: 'coach-db', active: true, expiresAt: { lte: new Date() } },
    select: { userId: true, orgId: true },
    orderBy: { expiresAt: 'asc' },
    take: limit,
  })
  for (const row of due) {
    const subject = row.userId ? { userId: row.userId } : { orgId: row.orgId! }
    await db.$transaction((tx) => recompute(tx, subject, 'coach-db'))
  }
}
export interface SubscriptionInput {
  externalId: string
  subject: Subject
  productKey: string
  planId?: string | null
  status: string
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd?: boolean
}
export async function recordSubscription(tx: Tx, source: Source, item: SubscriptionInput) {
  const { externalId, subject, ...data } = item
  await lock(tx, subjectKey(subject) + '/' + data.productKey)
  const previously = await tx.subscription.findUnique({
    where: { source_externalId: { source, externalId } },
  })
  if (
    previously &&
    (previously.userId !== (subject.userId ?? null) || previously.orgId !== (subject.orgId ?? null))
  )
    throw new Error('Subscription owner mismatch')
  await tx.subscription.upsert({
    where: { source_externalId: { source, externalId } },
    create: { ...subject, ...data, externalId, source },
    update: data,
  })
  if (previously && previously.productKey !== data.productKey)
    await recompute(tx, subject, previously.productKey)
  await recompute(tx, subject, data.productKey)
}
export interface SubscriptionSource {
  write(tx: Tx, input: SubscriptionInput): Promise<void>
}
const pendingStore: SubscriptionSource = {
  async write() {
    throw new Error('Receipt verification is pending store integration')
  },
}
export const subscriptionSources: Record<Source, SubscriptionSource> = {
  manual: { write: (tx, input) => recordSubscription(tx, 'manual', input) },
  stripe: { write: (tx, input) => recordSubscription(tx, 'stripe', input) },
  apple: pendingStore, // TODO verify signed App Store transactions before ingest.
  google: pendingStore, // TODO verify Play purchases and real-time notifications.
}
export async function manualGrant(
  actor: string,
  subject: Subject,
  productKey: string,
  end: Date | null,
  status = 'active',
) {
  await db.$transaction(async (tx) => {
    const admin = await tx.user.findUniqueOrThrow({ where: { id: actor } })
    if (!effectiveRoles(admin).includes('admin')) throw new Error('Administrator required')
    await subscriptionSources.manual.write(tx, {
      subject,
      productKey,
      externalId: subjectKey(subject) + '/' + productKey,
      status,
      currentPeriodEnd: end,
    })
    await tx.auditLog.create({
      data: {
        action: 'manual.' + status,
        subject: subjectKey(subject),
        detail: JSON.stringify({ actor, productKey, end }),
      },
    })
  })
}

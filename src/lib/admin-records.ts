import type { Prisma, CoachAccessStatus } from '@prisma/client'
import { db } from './db'

export type Filters = { product?: string; date?: string; status?: string; page?: string }

export type AdminQuery = Record<string, string | string[] | undefined>

export function filterValues(query: AdminQuery): Record<string, string> {
  // Match URLSearchParams exports when a field appears more than once.
  return Object.fromEntries(
    Object.entries(query).map(([k, v]) => [k, (Array.isArray(v) ? v.at(-1) : v) || '']),
  )
}

export function pageWindow(page?: string) {
  return {
    take: 25,
    skip: 25 * (Math.min(100000, Math.max(1, Number.parseInt(page || '1', 10) || 1)) - 1),
  }
}

export function listIntakes(
  { product, date, status }: Filters,
  window?: { take: number; skip: number },
) {
  const where: Prisma.CoachingIntakeWhereInput = {}
  if (product) where.subscription = { productKey: product }
  if (status === 'pending') where.reviewedAt = null
  if (date) {
    const start = new Date(date + 'T00:00:00.000Z')
    if (!Number.isFinite(+start) || start.toISOString().slice(0, 10) !== date) where.OR = []
    else where.createdAt = { gte: start, lt: new Date(+start + 86400000) }
  }
  return db.coachingIntake.findMany({
    ...window,
    where,
    orderBy: [{ createdAt: 'desc' }, { subscriptionId: 'asc' }],
    include: {
      subscription: {
        select: {
          productKey: true,
          product: { select: { name: true } },
          user: { select: { email: true } },
        },
      },
    },
  })
}

export function listCoachAccess({ status }: Filters, window?: { take: number; skip: number }) {
  const statuses: CoachAccessStatus[] = [
    'pending',
    'active',
    'to_remove',
    'granting',
    'revoking',
    'revoked',
  ]
  return db.coachDatabaseAccess.findMany({
    ...window,
    where: { status: statuses.find((s) => s === status) },
    orderBy: [{ status: 'asc' }, { userId: 'asc' }],
    include: { user: { select: { name: true, email: true } } },
  })
}

export const intakeHeaders = [
  'Submitted (UTC)',
  'Program',
  'Name',
  'Email',
  'Sport',
  'Position',
  'Age',
  'Goals',
  'Injuries',
  'Availability',
  'Review status',
]
export function intakeRow(i: Awaited<ReturnType<typeof listIntakes>>[number]) {
  return [
    i.createdAt.toISOString().slice(0, 10),
    i.subscription.product.name,
    i.name,
    i.subscription.user?.email || '',
    i.sport,
    i.position,
    String(i.age),
    i.goals,
    i.injuries,
    i.availability,
    i.reviewedAt ? 'Reviewed' : 'Pending',
  ]
}

export const accessHeaders = ['Name', 'Email', 'Status', 'Connector mode', 'Last result']
export function accessRow(task: Awaited<ReturnType<typeof listCoachAccess>>[number]) {
  return [
    task.user.name || '',
    task.user.email,
    task.status.replace('_', ' '),
    task.connectorMode,
    task.lastResult || 'No result recorded',
  ]
}

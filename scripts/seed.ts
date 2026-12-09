import { db } from '../src/lib/db'
import { reconcileCoachAccess } from '../src/lib/coach-access'
import { syncCatalog } from '../src/lib/catalog'
import { mockMode } from '../src/lib/config'
import { manualGrant } from '../src/lib/entitlements'
import { scopes } from '../src/lib/oidc'
async function main() {
  await syncCatalog()
  // Existing subscriptions can predate managed invitations. Queue each effective grant once.
  const existing = await db.user.findMany({
    where: {
      OR: [
        {
          coachDatabaseAccess: { status: { in: ['pending', 'to_remove', 'granting', 'revoking'] } },
        },
        { entitlements: { some: { productKey: 'coach-db', active: true } } },
        {
          memberships: {
            some: {
              organization: { entitlements: { some: { productKey: 'coach-db', active: true } } },
            },
          },
        },
      ],
    },
    select: { id: true },
  })
  for (const user of existing) await reconcileCoachAccess(user.id)
  if (!mockMode()) return
  for (const [id, type, uri] of [
    ['training-web', 'web', 'http://localhost:4100/callback'],
    ['mocap-mobile', 'mobile', 'com.yourbrand.mocap://callback'],
  ] as const) {
    await db.appClient.upsert({
      where: { id },
      create: { id, type, redirectUris: [uri], allowedScopes: scopes },
      update: {},
    })
  }
  const admin = await db.user.upsert({
    where: { email: 'admin@example.test' },
    update: {},
    create: { name: 'Demo Admin', email: 'admin@example.test', roles: ['admin', 'coach'] },
  })
  const coach = await db.user.upsert({
    where: { email: 'coach@example.test' },
    update: {},
    create: { name: 'Demo Coach', email: 'coach@example.test', roles: ['coach'] },
  })
  await db.user.upsert({
    where: { email: 'athlete@example.test' },
    update: {},
    create: {
      name: 'Demo Athlete',
      email: 'athlete@example.test',
      roles: ['athlete'],
      sport: 'Baseball',
    },
  })
  if (!(await db.subscription.findFirst({ where: { userId: coach.id } })))
    await manualGrant(admin.id, { userId: coach.id }, 'coach-db', null)
}
main()
  .catch(() => {
    console.error('Database seed failed')
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())

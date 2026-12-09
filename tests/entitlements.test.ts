import { authorize, exchange, digest } from '../src/lib/oidc'
import { randomBytes } from 'node:crypto'
import { jwtVerify, createRemoteJWKSet } from 'jose'
import { fourthProduct as fixture } from './fixtures/fourth-product'
import { beforeAll, afterAll, test, expect } from 'vitest'
import { db } from '../src/lib/db'
import {
  recordSubscription,
  expireCoachAccess,
  userProducts,
  manualGrant,
  subscriptionSources,
  setMembership,
} from '../src/lib/entitlements'
import { products, plansFor } from '../src/products.config'
import { syncCatalog } from '../src/lib/catalog'
import { purchasable } from '../src/lib/billing'
import { randomUUID } from 'node:crypto'
let userId: string, orgId: string, adminId: string
const future = new Date(Date.now() + 86400000)
beforeAll(async () => {
  userId = (await db.user.create({ data: { email: randomUUID() + '@example.test' } })).id
  adminId = (await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' } })).id
  orgId = (
    await db.organization.create({
      data: { name: 'Test team', memberships: { create: { userId } } },
    })
  ).id
})
afterAll(() => db.$disconnect())
test('multiple sources and team access survive individual revocation and respect expiry', async () => {
  await manualGrant(adminId, { orgId }, 'training', future)
  await db.$transaction((tx) =>
    recordSubscription(tx, 'stripe', {
      subject: { userId },
      productKey: 'training',
      externalId: 'multi-source',
      status: 'active',
      currentPeriodEnd: null,
    }),
  )
  let p = (await userProducts(userId))[0]
  expect(p.active).toBe(true)
  expect(p.sources.sort()).toEqual(['manual', 'stripe'])
  expect(p.expiresAt).toBeNull()
  await manualGrant(adminId, { orgId }, 'training', future, 'canceled')
  expect((await userProducts(userId))[0].sources).toEqual(['stripe'])
  await db.$transaction((tx) =>
    recordSubscription(tx, 'stripe', {
      subject: { userId },
      productKey: 'training',
      externalId: 'multi-source',
      status: 'active',
      currentPeriodEnd: new Date(0),
    }),
  )
  p = (await userProducts(userId))[0]
  expect(p.active).toBe(false)
  const changes = await db.auditLog.findMany({
    where: { subject: userId, action: { startsWith: 'entitlement.' } },
    orderBy: { createdAt: 'asc' },
  })
  expect(changes.map((c) => c.action)).toEqual(['entitlement.granted', 'entitlement.revoked'])
})
test('admin-only grants and reserved receipt adapters', async () => {
  await expect(manualGrant(userId, { userId }, 'training', null)).rejects.toThrow('Administrator')
  for (const source of ['apple', 'google'] as const)
    await expect(
      subscriptionSources[source].write(db, {
        subject: { userId },
        externalId: 'pending',
        productKey: 'training',
        status: 'active',
        currentPeriodEnd: null,
      }),
    ).rejects.toThrow('Receipt')
})
test('add products by config only: catalog, checkout, grants and token claims', async () => {
  products.push(fixture)
  try {
    await syncCatalog([fixture])
    const plan = purchasable('fourth-fixture-month')
    expect(plan.amount).toBe(11)
    expect(() => purchasable('fourth-fixture-year')).toThrow()
    expect(plan.trialDays).toBe(3)
    expect(await db.plan.count({ where: { productKey: fixture.key } })).toBe(
      plansFor(fixture).length,
    )
    await db.$transaction((tx) =>
      subscriptionSources.stripe.write(tx, {
        subject: { userId },
        externalId: 'fixture-four',
        productKey: plan.productKey,
        planId: plan.id,
        status: 'trialing',
        currentPeriodEnd: future,
      }),
    )
    expect(await userProducts(userId)).toContainEqual({
      productKey: fixture.key,
      active: true,
      sources: ['stripe'],
      expiresAt: future,
    })
    const verifier = randomBytes(32).toString('base64url')
    const redirectUri = 'http://localhost:4100/callback'
    const callback = await authorize(
      userId,
      new URLSearchParams({
        client_id: 'training-web',
        response_type: 'code',
        scope: 'openid entitlements',
        redirect_uri: redirectUri,
        code_challenge_method: 'S256',
        code_challenge: digest(verifier),
      }),
    )
    const tokens = await exchange(
      new URLSearchParams({
        client_id: 'training-web',
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code: new URL(callback).searchParams.get('code')!,
        code_verifier: verifier,
      }),
    )
    const issuer = process.env.APP_URL!
    const { payload } = await jwtVerify(
      tokens.access_token,
      createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer)),
      { issuer, audience: 'training-web', algorithms: ['RS256'] },
    )
    expect(payload.entitlements).toContain(fixture.key)
  } finally {
    products.pop()
  }
})
test('expired grant disappears on reads before the next reconciliation', async () => {
  await manualGrant(adminId, { userId }, 'training', new Date(Date.now() + 400))
  expect((await userProducts(userId)).find((p) => p.productKey === 'training')?.active).toBe(true)
  await new Promise((r) => setTimeout(r, 460))
  expect((await userProducts(userId)).find((p) => p.productKey === 'training')?.active).toBe(false)
})

test('membership changes publish effective access from existing team grants', async () => {
  const team = await db.organization.create({ data: { name: 'Seat test' } })
  await manualGrant(adminId, { orgId: team.id }, 'coach-db', null)
  await db.$transaction((tx) => setMembership(tx, userId, team.id, true))
  expect((await userProducts(userId)).some((p) => p.productKey === 'coach-db' && p.active)).toBe(
    true,
  )
  await db.$transaction((tx) => setMembership(tx, userId, team.id, false))
  expect((await userProducts(userId)).some((p) => p.productKey === 'coach-db' && p.active)).toBe(
    false,
  )
  expect(
    await db.auditLog.count({
      where: { action: 'entitlement.revoked', subject: userId, detail: 'coach-db' },
    }),
  ).toBe(1)
})

test('a scheduled Coach Database cancellation bounds retry access and queues removal at period end', async () => {
  const u = await db.user.create({ data: { email: randomUUID() + '@example.test' } })
  const write = (end: Date) =>
    db.$transaction((tx) =>
      recordSubscription(tx, 'stripe', {
        subject: { userId: u.id },
        productKey: 'coach-db',
        externalId: 'period-end-retry',
        status: 'past_due',
        cancelAtPeriodEnd: true,
        currentPeriodEnd: end,
      }),
    )
  await write(future)
  expect((await userProducts(u.id))[0]).toMatchObject({ active: true, expiresAt: future })
  // Advance the persisted deadlines while the last Stripe snapshot still says past due.
  await db.subscription.update({
    where: { source_externalId: { source: 'stripe', externalId: 'period-end-retry' } },
    data: { currentPeriodEnd: new Date(0) },
  })
  await db.entitlement.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(0) } })
  expect((await userProducts(u.id))[0].active).toBe(false)
  await expireCoachAccess()
  await expireCoachAccess()
  expect((await userProducts(u.id))[0].active).toBe(false)
  expect((await db.coachDatabaseAccess.findUniqueOrThrow({ where: { userId: u.id } })).status).toBe(
    'to_remove',
  )
})

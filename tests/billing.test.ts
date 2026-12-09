import { reconcileStripe } from '../src/lib/reconciliation'
import { syncCatalog } from '../src/lib/catalog'
import { products } from '../src/products.config'
import Stripe from 'stripe'
import { vi, expect, test, beforeAll, afterAll } from 'vitest'
import { randomBytes } from 'node:crypto'
import { db } from '../src/lib/db'
import { handleStripe, checkout, portal, purchasable } from '../src/lib/billing'
import { userProducts } from '../src/lib/entitlements'
const secret = randomBytes(32).toString('hex')
const stripe = new Stripe('mock-client')
const sub = {
  id: 'sub_fixture',
  customer: 'cus_fixture',
  metadata: {},
  status: 'active',
  cancel_at_period_end: false,
  items: {
    data: [
      { price: { id: 'price_fixture' }, current_period_end: Math.floor(Date.now() / 1000) + 10000 },
    ],
  },
}
let userId: string,
  sequence = 0
const retrieve = vi
  .spyOn(stripe.subscriptions, 'retrieve')
  .mockImplementation(
    async () => structuredClone(sub) as unknown as Stripe.Response<Stripe.Subscription>,
  )
beforeAll(async () => {
  userId = (
    await db.user.create({
      data: { email: 'billing@example.test', stripeCustomerId: sub.customer },
    })
  ).id
  await db.plan.update({
    where: { id: 'coach-db-month' },
    data: { stripePriceId: 'price_fixture' },
  })
})
afterAll(() => db.$disconnect())
function fixture(type: string, id = 'evt_' + ++sequence) {
  const object = type.startsWith('invoice.')
    ? { parent: { subscription_details: { subscription: sub.id } } }
    : type.startsWith('checkout.')
      ? { subscription: sub.id, client_reference_id: userId }
      : type === 'charge.refunded'
        ? { id: 'ch_refunded', refunded: true, customer: sub.customer }
        : sub
  const payload = JSON.stringify({ id, type, data: { object } })
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret })
  return { payload, header, id }
}
async function send(event: ReturnType<typeof fixture>) {
  await handleStripe(event.payload, event.header, stripe, secret)
}
test('signed Checkout, subscription and invoice events update the audit log and effective access', async () => {
  for (const [type, status, active] of [
    ['checkout.session.completed', 'active', true],
    ['customer.subscription.created', 'trialing', true],
    ['customer.subscription.updated', 'active', true],
    ['invoice.payment_failed', 'past_due', true],
    ['invoice.paid', 'active', true],
    ['customer.subscription.deleted', 'canceled', false],
  ] as const) {
    sub.status = status
    const event = fixture(type)
    await send(event)
    expect((await userProducts(userId))[0].active).toBe(active)
    expect(await db.webhookEvent.findUnique({ where: { id: event.id } })).toBeTruthy()
    expect(await db.auditLog.count({ where: { action: type, detail: event.id } })).toBe(1)
  }
})
test('duplicate signed deliveries process once and late events read canonical Stripe state', async () => {
  sub.status = 'canceled'
  const late = fixture('customer.subscription.updated')
  const before = retrieve.mock.calls.length
  await Promise.all([send(late), send(late)])
  expect(retrieve.mock.calls.length - before).toBe(1)
  expect((await userProducts(userId))[0].active).toBe(false)
})
test('invalid signatures are rejected and provider errors remain retryable', async () => {
  const event = fixture('invoice.paid')
  await expect(handleStripe(event.payload + ' ', event.header, stripe, secret)).rejects.toThrow()
  retrieve.mockRejectedValueOnce(new Error('Stripe unavailable'))
  await expect(send(event)).rejects.toThrow()
  expect(await db.webhookEvent.findUnique({ where: { id: event.id } })).toBeNull()
  await send(event)
})
test('Coach Database retains access through retries and creates a removal task at the unpaid cutoff', async () => {
  sub.status = 'past_due'
  process.env.PAST_DUE_ACCESS = 'false'
  try {
    await send(fixture('invoice.payment_failed'))
    expect((await userProducts(userId))[0].active).toBe(true)
  } finally {
    delete process.env.PAST_DUE_ACCESS
  }
  expect((await db.coachDatabaseAccess.findUniqueOrThrow({ where: { userId } })).status).toBe(
    'pending',
  )
  sub.status = 'unpaid'
  await send(fixture('customer.subscription.updated'))
  expect((await db.coachDatabaseAccess.findUniqueOrThrow({ where: { userId } })).status).toBe(
    'to_remove',
  )
  expect((await userProducts(userId))[0].active).toBe(false)
})
test('real-mode Checkout and Portal parameters use mocked Stripe transport only', async () => {
  const user = await db.user.create({ data: { email: 'buyer@example.test' } })
  vi.stubEnv('PLATFORM_LOCAL', '0')
  vi.stubEnv('STRIPE_PRICE_COACH_DB_MONTH', 'price_fixture')
  vi.stubEnv('STRIPE_TAX', 'true')
  const session = { url: 'https://checkout.example.test/session' }
  const fake = {
    customers: { create: vi.fn().mockResolvedValue({ id: 'cus_buyer' }) },
    checkout: { sessions: { create: vi.fn().mockResolvedValue(session) } },
    billingPortal: { sessions: { create: vi.fn().mockResolvedValue(session) } },
  }
  const provider = fake as unknown as Stripe
  try {
    expect(await checkout(user, 'coach-db-month', provider)).toContain('checkout.example.test')
    const updated = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    await checkout(updated, 'coach-db-month', provider)
    await portal(updated, provider)
    expect(fake.customers.create).toHaveBeenCalledTimes(1)
    expect(fake.checkout.sessions.create.mock.calls[0][0]).toMatchObject({
      mode: 'subscription',
      customer: 'cus_buyer',
      client_reference_id: user.id,
      allow_promotion_codes: true,
      automatic_tax: { enabled: true },
    })
    expect(fake.billingPortal.sessions.create).toHaveBeenCalledOnce()
    expect(() => purchasable('training-month')).toThrow()
  } finally {
    vi.unstubAllEnvs()
  }
})

test('reconciliation recovers a missed event, a missed cancellation and a grandfathered price', async () => {
  const catalog = [products.find((p) => p.key === 'coach-db')!]
  vi.stubEnv('STRIPE_PRICE_COACH_DB_MONTH', 'price_old')
  await syncCatalog(catalog)
  vi.stubEnv('STRIPE_PRICE_COACH_DB_MONTH', 'price_new')
  await syncCatalog(catalog)
  const recovered = {
    ...sub,
    id: 'sub_recovered',
    status: 'active',
    items: { data: [{ ...sub.items.data[0], price: { id: 'price_old' } }] },
  }
  const canceled = { ...sub, status: 'canceled', items: recovered.items }
  const provider = {
    subscriptions: {
      list: async function* () {
        yield recovered
      },
      retrieve: async (id: string) =>
        id === recovered.id
          ? recovered
          : id === sub.id
            ? canceled
            : { ...sub, id, customer: 'unrelated' },
    },
  } as unknown as Stripe
  try {
    expect(await reconcileStripe(provider)).toEqual([])
    expect(
      await db.subscription.findUniqueOrThrow({
        where: { source_externalId: { source: 'stripe', externalId: recovered.id } },
      }),
    ).toMatchObject({ status: 'active', planId: 'coach-db-month' })
    expect(
      await db.subscription.findUniqueOrThrow({
        where: { source_externalId: { source: 'stripe', externalId: sub.id } },
      }),
    ).toMatchObject({ status: 'canceled' })
  } finally {
    vi.unstubAllEnvs()
  }
})

test('Stripe coaching checkout returns to intake and rejects retired annual offers', async () => {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  vi.stubEnv('PLATFORM_LOCAL', '0')
  vi.stubEnv('STRIPE_PRICE_THROWING_MONTH', 'price_throwing')
  const create = vi.fn().mockResolvedValue({ url: 'https://checkout.example.test/coaching' })
  try {
    await checkout(user, 'throwing-month', {
      checkout: { sessions: { create } },
    } as unknown as Stripe)
    expect(create.mock.calls[0][0].success_url).toBe(process.env.APP_URL + '/intake/throwing')
    for (const p of products) expect(() => purchasable(p.key + '-year')).toThrow()
  } finally {
    vi.unstubAllEnvs()
  }
})

test('a refund appears in the webhook log without canceling the subscription', async () => {
  const event = fixture('charge.refunded')
  const reads = retrieve.mock.calls.length
  await send(event)
  expect(await db.webhookEvent.findUnique({ where: { id: event.id } })).toMatchObject({
    type: 'charge.refunded',
  })
  expect(retrieve.mock.calls.length).toBe(reads)
})

test('an old Stripe signature is rejected before fetching or persisting an event', async () => {
  const e = fixture('invoice.paid')
  const stale = stripe.webhooks.generateTestHeaderString({
    payload: e.payload,
    secret,
    timestamp: Math.floor(Date.now() / 1000) - 600,
  })
  const calls = retrieve.mock.calls.length
  await expect(handleStripe(e.payload, stale, stripe, secret)).rejects.toThrow()
  expect(retrieve.mock.calls.length).toBe(calls)
  expect(await db.webhookEvent.count({ where: { id: e.id } })).toBe(0)
})

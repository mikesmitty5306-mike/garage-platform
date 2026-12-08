import Stripe from 'stripe'
import type { User } from '@prisma/client'
import { db, type Tx } from './db'
import { required, origin, mockMode } from './config'
import { lock, subscriptionSources } from './entitlements'
import { drain } from './outbox'
import { products, plansFor } from '../products.config'

export function stripeClient() {
  return new Stripe(required('STRIPE_SECRET_KEY'), { timeout: 8000, maxNetworkRetries: 1 })
}
export function purchasable(planId: string) {
  const plan = products
    .filter((p) => p.status === 'live')
    .flatMap(plansFor)
    .find((p) => p.id === planId)
  if (!plan) throw new Error('This plan is unavailable')
  return plan
}
export function checkoutReturn(productKey: string) {
  return products.find((p) => p.key === productKey)?.kind === 'coaching'
    ? '/intake/' + encodeURIComponent(productKey)
    : '/dashboard?checkout=complete'
}
export async function checkout(user: User, planId: string, provider?: Stripe) {
  const plan = purchasable(planId)
  const existing = await db.subscription.findFirst({
    where: {
      userId: user.id,
      productKey: plan.productKey,
      source: 'stripe',
      status: { in: ['active', 'trialing', 'past_due'] },
    },
  })
  if (existing) return portal(user, provider)
  if (mockMode()) return '/demo/checkout?plan=' + encodeURIComponent(planId)
  if (!plan.stripePriceId) throw new Error('Configure the Stripe price for ' + planId)
  const stripe = provider ?? stripeClient()
  const customer =
    user.stripeCustomerId ??
    (
      await stripe.customers.create(
        { email: user.email, metadata: { userId: user.id } },
        { idempotencyKey: 'platform-customer-' + user.id },
      )
    ).id
  if (!user.stripeCustomerId)
    await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customer } })
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      line_items: [{ price: plan.stripePriceId, quantity: 1 }],
      allow_promotion_codes: true,
      automatic_tax: { enabled: process.env.STRIPE_TAX === 'true' },
      customer_update: { address: 'auto' },
      subscription_data: {
        metadata: { userId: user.id },
        ...(plan.trialDays ? { trial_period_days: plan.trialDays } : {}),
      },
      success_url: origin() + checkoutReturn(plan.productKey),
      cancel_url: origin() + '/pricing',
    },
    { idempotencyKey: ['checkout', user.id, planId, Math.floor(Date.now() / 60000)].join('-') },
  )
  if (!session.url) throw new Error('Checkout URL unavailable')
  return session.url
}
export async function portal(user: User, provider?: Stripe) {
  if (mockMode()) return '/demo/billing'
  if (!user.stripeCustomerId) throw new Error('No Stripe billing account yet')
  return (
    await (provider ?? stripeClient()).billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: origin() + '/dashboard',
    })
  ).url
}
function ref(value: unknown) {
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string')
    return value.id
  return null
}
export function subscriptionId(event: Stripe.Event) {
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return event.data.object.id
    case 'checkout.session.completed':
      return ref(event.data.object.subscription)
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const invoice = event.data.object
      return (
        ref(invoice.parent?.subscription_details?.subscription) ||
        ref((invoice as unknown as { subscription?: unknown }).subscription)
      )
    }
    default:
      return null
  }
}
export async function syncStripe(tx: Tx, sub: Stripe.Subscription) {
  const customer = ref(sub.customer)
  if (!customer) throw new Error('Missing subscription customer')
  const prior = await tx.subscription.findUnique({
    where: { source_externalId: { source: 'stripe', externalId: sub.id } },
  })
  const owner = await tx.user.findUnique({ where: { stripeCustomerId: customer } })
  if (!owner && !prior?.orgId) {
    if (sub.metadata?.userId) throw new Error('Platform customer mapping missing')
    return // Other products sharing this Stripe account are outside the platform.
  }
  const subject = prior?.orgId ? { orgId: prior.orgId } : { userId: owner!.id }
  const item = sub.items.data[0]
  const plan =
    item &&
    (await tx.plan.findFirst({
      where: {
        OR: [{ stripePriceId: item.price.id }, { prices: { some: { id: item.price.id } } }],
      },
    }))
  if (!plan || sub.items.data.length !== 1)
    throw new Error('Unsupported subscription items or unknown Stripe price')
  await subscriptionSources.stripe.write(tx, {
    externalId: sub.id,
    subject,
    productKey: plan.productKey,
    planId: plan.id,
    status: sub.status,
    currentPeriodEnd: new Date(item.current_period_end * 1000),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  })
}
export async function handleStripe(raw: string, signature: string, stripe: Stripe, secret: string) {
  const event = stripe.webhooks.constructEvent(raw, signature, secret)
  const id = subscriptionId(event)
  await db.$transaction(
    async (tx) => {
      await lock(tx, 'event/' + event.id)
      if (await tx.webhookEvent.findUnique({ where: { id: event.id } })) return
      if (id) {
        // Re-read the authoritative Stripe object under a per-subscription lock.
        await lock(tx, 'stripe/' + id)
        const subscription = await stripe.subscriptions.retrieve(id)
        await syncStripe(tx, subscription)
        await tx.auditLog.create({ data: { action: event.type, subject: id, detail: event.id } })
      }
      await tx.webhookEvent.create({ data: { id: event.id, type: event.type } })
    },
    { timeout: 30000 },
  )
  await drain()
}
export async function mockPurchase(userId: string, planId: string, cancel = false) {
  if (!mockMode()) throw new Error('Local checkout only')
  const plan = cancel ? await db.plan.findUnique({ where: { id: planId } }) : purchasable(planId)
  if (!plan) throw new Error('Unknown plan')
  await db.$transaction(async (tx) => {
    await subscriptionSources.stripe.write(tx, {
      subject: { userId },
      externalId: 'demo-' + userId + '-' + plan.productKey,
      productKey: plan.productKey,
      planId: plan.id,
      status: cancel ? 'canceled' : 'active',
      currentPeriodEnd: new Date(Date.now() + (plan.interval === 'year' ? 365 : 30) * 86400000),
    })
    await tx.auditLog.create({
      data: {
        subject: userId,
        action: cancel ? 'demo.canceled' : 'demo.purchased',
        detail: planId,
      },
    })
  })
  await drain()
}

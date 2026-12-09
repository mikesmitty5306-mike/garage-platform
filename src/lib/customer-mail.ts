import type { Subscription } from '@prisma/client'
import type { Tx } from './db'
import { products } from '../products.config'
import { origin } from './config'

type State = Pick<Subscription, 'status' | 'cancelAtPeriodEnd' | 'currentPeriodEnd'>
const paid = (state?: State | null) => state && ['active', 'trialing'].includes(state.status)

export function billingNotice(previous: State | null, current: State) {
  if (paid(current)) {
    if (
      current.cancelAtPeriodEnd &&
      (!previous?.cancelAtPeriodEnd ||
        current.currentPeriodEnd?.getTime() !== previous.currentPeriodEnd?.getTime())
    )
      return 'ending'
    if (previous?.status === 'past_due') return 'recovered'
    if (!paid(previous)) return 'started'
    if (previous?.cancelAtPeriodEnd && !current.cancelAtPeriodEnd) return 'continuing'
  }
  if (previous?.status === current.status) return null
  if (['past_due', 'incomplete'].includes(current.status)) return 'payment_failed'
  if (
    previous &&
    ['canceled', 'unpaid', 'paused', 'incomplete_expired'].includes(current.status) &&
    !['canceled', 'unpaid', 'paused', 'incomplete_expired'].includes(previous.status)
  )
    return 'ended'
  return null
}

export async function queueCustomerMail(tx: Tx, subscription: Subscription, kind: string) {
  if (!subscription.userId) return
  await tx.delivery.create({
    data: {
      target: 'customer-email',
      kind,
      payload: {
        subscriptionId: subscription.id,
        userId: subscription.userId,
        productKey: subscription.productKey,
        status: subscription.status,
        end: subscription.currentPeriodEnd?.toISOString().slice(0, 10) || '',
      },
    },
  })
}

export function customerEmail(kind: string, data: Record<string, string>) {
  const product = products.find((p) => p.key === data.productKey)
  if (!product) throw new Error('Unknown product')
  const dashboard = origin() + '/dashboard'
  const messages: Record<string, string> = {
    started:
      'Your subscription is active.' +
      (product.kind === 'coaching'
        ? ' Complete your coaching intake.\n\n' + origin() + '/intake/' + product.key
        : ''),
    recovered: 'Your payment is up to date. Your subscription is active.',
    payment_failed:
      'Your payment failed. ' +
      (data.status === 'past_due' && product.key === 'coach-db'
        ? 'Your database access continues while Stripe retries the payment. '
        : product.kind === 'coaching'
          ? 'Coaching intake is available when your payment is up to date. '
          : '') +
      'Open Billing history on your dashboard to check your payment method and retry.',
    ending:
      'Your subscription will end' +
      (data.end ? ' on ' + data.end + ' (UTC).' : ' at the end of the billing period.') +
      ' You have access until then.',
    continuing: 'Your subscription will continue at the end of this billing period.',
    ended: 'This subscription has ended. You can subscribe again from the pricing page.',
    intake_received: 'We received your coaching intake. The trainer can now review your answers.',
  }
  if (!Object.hasOwn(messages, kind)) throw new Error('Unknown customer notification')
  return {
    subject:
      product.name + (kind === 'intake_received' ? ' intake received' : ' subscription update'),
    text: product.name + '\n\n' + messages[kind] + '\n\n' + dashboard,
  }
}

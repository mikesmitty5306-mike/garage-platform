import Stripe from 'stripe'
import { handleStripe, stripeClient } from '@/lib/billing'
import { peer, rateLimit } from '@/lib/security'
import { required, mockMode } from '@/lib/config'
export async function POST(req: Request) {
  if (!(await rateLimit('stripe:' + peer(req), 600, 60))) return new Response(null, { status: 429 })
  if (mockMode()) return new Response('Local billing simulator enabled', { status: 503 })
  const signature = req.headers.get('stripe-signature')
  if (!signature) return new Response('Missing signature', { status: 400 })
  try {
    await handleStripe(
      await req.text(),
      signature,
      stripeClient(),
      required('STRIPE_WEBHOOK_SECRET'),
    )
    return Response.json({ received: true })
  } catch (e) {
    if (e instanceof Stripe.errors.StripeSignatureVerificationError || e instanceof SyntaxError)
      return new Response('Invalid event', { status: 400 })
    console.error('Stripe processing failed', e instanceof Error ? e.name : 'error')
    return new Response('Retry later', { status: 503 })
  }
}

import { requireUser } from '@/lib/session'
import { mockMode } from '@/lib/config'
import { portal } from '@/lib/billing'
import { noStore } from '@/lib/security'

export async function GET() {
  const user = await requireUser('/billing/history')
  const location = user.stripeCustomerId || mockMode() ? await portal(user) : '/dashboard'
  return new Response(null, { status: 303, headers: { Location: location, ...noStore } })
}

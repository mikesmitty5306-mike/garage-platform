import { requireUser } from '@/lib/session'
import { db } from '@/lib/db'
import { AccessRequiredError, coachConnector } from '@/connectors'

export async function GET() {
  const user = await requireUser('/open/coach-db')
  try {
    const location = await coachConnector().open(user)
    await db.auditLog.create({ data: { action: 'coach-db.opened', subject: user.id } })
    return new Response(null, {
      status: 302,
      headers: { Location: location, 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    if (!(error instanceof AccessRequiredError)) throw error
    return new Response('Your account needs active Coach Database access.', { status: 403 })
  }
}

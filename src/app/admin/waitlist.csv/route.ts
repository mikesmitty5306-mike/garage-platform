import { csvDownload } from '@/lib/csv'
import { currentUser } from '@/lib/session'
import { db } from '@/lib/db'
export async function GET() {
  const user = await currentUser()
  if (!user?.roles.includes('admin')) return new Response(null, { status: 403 })
  const rows = await db.waitlistEntry.findMany({ orderBy: { createdAt: 'asc' } })
  return csvDownload('waitlist.csv', [
    ['Email', 'Product', 'Joined'],
    ...rows.map((r) => [r.email, r.productKey, r.createdAt.toISOString()]),
  ])
}

import { currentUser } from '@/lib/session'
import { db } from '@/lib/db'
const cell = (s: string) => '"' + (/^[=+@\-\s]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
export async function GET() {
  const user = await currentUser()
  if (!user?.roles.includes('admin')) return new Response(null, { status: 403 })
  const rows = await db.waitlistEntry.findMany({ orderBy: { createdAt: 'asc' } })
  const csv = [
    ['Email', 'Product', 'Joined'],
    ...rows.map((r) => [r.email, r.productKey, r.createdAt.toISOString()]),
  ]
    .map((r) => r.map(cell).join(','))
    .join('\r\n')
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="waitlist.csv"',
      'Cache-Control': 'no-store',
    },
  })
}

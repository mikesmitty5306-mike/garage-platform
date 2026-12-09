import { currentUser } from '@/lib/session'
import { csvDownload } from '@/lib/csv'
import { listCoachAccess, accessHeaders, accessRow } from '@/lib/admin-records'

export async function GET(req: Request) {
  const user = await currentUser()
  if (!user?.roles.includes('admin')) return new Response(null, { status: 403 })
  const rows = await listCoachAccess(Object.fromEntries(new URL(req.url).searchParams))
  return csvDownload('coach-database.csv', [accessHeaders, ...rows.map(accessRow)])
}

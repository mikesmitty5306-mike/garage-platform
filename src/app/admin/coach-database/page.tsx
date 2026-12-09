import Link from 'next/link'
import { Shell } from '@/components/ui'
import { adminUser } from '@/lib/session'
import { listCoachAccess, pageWindow, type AdminQuery, filterValues } from '@/lib/admin-records'
import { AccessTable, RecordPages } from '../records'

export default async function CoachDatabase({
  searchParams,
}: {
  searchParams: Promise<AdminQuery>
}) {
  await adminUser()
  const { status = '', page } = filterValues(await searchParams)
  const filters = new URLSearchParams({ status })
  const window = pageWindow(page)
  const rows = await listCoachAccess({ status }, { ...window, take: window.take + 1 })
  return (
    <Shell eyebrow="Administration" title="Database accounts">
      <Link className="textlink" href="/admin">
        Return to Admin
      </Link>
      <form className="stack narrow" action="/admin/coach-database">
        <label>
          Account status
          <select name="status" defaultValue={status}>
            <option value="">All accounts</option>
            <option value="pending">Pending</option>
            <option value="granting">Grant queued</option>
            <option value="revoking">Revoke queued</option>
            <option value="revoked">Revoked</option>
            <option value="active">Active</option>
            <option value="to_remove">To remove</option>
          </select>
        </label>
        <button className="btn">Filter accounts</button>
      </form>
      <AccessTable inAccountList access={rows.slice(0, window.take)} />
      <a className="textlink" href={'/admin/coach-database.csv?' + filters} download>
        Export matching accounts as CSV
      </a>
      <RecordPages
        path="/admin/coach-database"
        filters={filters}
        skip={window.skip}
        hasMore={rows.length > window.take}
      />
    </Shell>
  )
}

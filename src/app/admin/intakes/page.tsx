import Link from 'next/link'
import { Shell } from '@/components/ui'
import { products } from '@/products.config'
import { adminUser } from '@/lib/session'
import { listIntakes, pageWindow, type AdminQuery, filterValues } from '@/lib/admin-records'
import { IntakeTable, RecordPages } from '../records'

export default async function Intakes({ searchParams }: { searchParams: Promise<AdminQuery> }) {
  await adminUser()
  const { product = '', date = '', status = '', page } = filterValues(await searchParams)
  const filters = new URLSearchParams({ product, date, status })
  const window = pageWindow(page)
  const rows = await listIntakes({ product, date, status }, { ...window, take: window.take + 1 })
  return (
    <Shell eyebrow="Administration" title="Intake review">
      <Link className="textlink" href="/admin">
        Return to Admin
      </Link>
      <form className="stack narrow" action="/admin/intakes">
        <label>
          Product
          <select name="product" defaultValue={product}>
            <option value="">All coaching products</option>
            {products
              .filter((p) => p.kind === 'coaching')
              .map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Submission date (UTC)
          <input type="date" name="date" defaultValue={date} />
        </label>
        <label>
          Review status
          <select name="status" defaultValue={status}>
            <option value="">All intakes</option>
            <option value="pending">Pending review</option>
          </select>
        </label>
        <button className="btn">Filter intakes</button>
      </form>
      <IntakeTable intakes={rows.slice(0, window.take)} />
      <a className="textlink" href={'/admin/intakes.csv?' + filters} download>
        Export matching intakes as CSV
      </a>
      <RecordPages
        path="/admin/intakes"
        filters={filters}
        skip={window.skip}
        hasMore={rows.length > window.take}
      />
    </Shell>
  )
}

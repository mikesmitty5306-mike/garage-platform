import { Pool } from 'pg'

export const dynamic = 'force-dynamic'

// Keep probe timeouts independent of billing transactions and long-running admin queries.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 1200,
  query_timeout: 1200,
  allowExitOnIdle: true,
})
// pg removes a failed idle connection. The next probe will open a new one.
pool.on('error', () => {})

export async function GET() {
  const ok =
    Boolean(process.env.DATABASE_URL) &&
    (await pool.query('SELECT 1').then(
      () => true,
      () => false,
    ))
  return Response.json(
    { ok, db: ok },
    {
      status: ok ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}

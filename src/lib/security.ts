import { createHash } from 'node:crypto'
import { db } from './db'
import { origin } from './config'
export function localReturn(value: unknown, fallback = '/dashboard') {
  if (typeof value !== 'string') return fallback
  try {
    const url = new URL(value, origin())
    return url.origin === origin() ? url.pathname + url.search : fallback
  } catch {
    return fallback
  }
}
export async function rateLimit(key: string, max: number, seconds: number) {
  const slot = Math.floor(Date.now() / (seconds * 1000))
  const id = createHash('sha256')
    .update(key + ':' + slot)
    .digest('hex')
  const [row] = await db.$queryRaw<
    { count: number }[]
  >`INSERT INTO "RateBucket" ("key","count","expiresAt") VALUES (${id},1,${new Date((slot + 1) * seconds * 1000)}) ON CONFLICT ("key") DO UPDATE SET count="RateBucket".count+1 RETURNING count`
  return row.count <= max
}
export function peer(req: Request) {
  return req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local'
}
export const noStore = { 'Cache-Control': 'no-store', Pragma: 'no-cache' }

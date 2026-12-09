import { once } from 'node:events'
import { createServer, type AddressInfo, type Socket } from 'node:net'
import { expect, test, vi } from 'vitest'

test('the health probe returns a bounded 503 when a database accepts TCP but never answers', async () => {
  const peers = new Set<Socket>()
  const stalled = createServer((socket) => {
    peers.add(socket)
    socket.on('close', () => peers.delete(socket))
  })
  stalled.listen(0, '127.0.0.1')
  await once(stalled, 'listening')
  try {
    const { port } = stalled.address() as AddressInfo
    vi.stubEnv('DATABASE_URL', 'postgresql://fixture@127.0.0.1:' + port + '/fixture')
    const { GET } = await import('../src/app/api/health/route')
    const started = Date.now()
    const response = await GET()
    expect(Date.now() - started).toBeLessThan(4500)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ ok: false, db: false })
    expect(response.headers.get('cache-control')).toBe('no-store')
  } finally {
    vi.unstubAllEnvs()
    for (const socket of peers) socket.destroy()
    stalled.close()
  }
}, 8000)

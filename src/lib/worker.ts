import { drain } from './outbox'
const runtime = globalThis as typeof globalThis & { platformWorker?: NodeJS.Timeout }
export function startDeliveries() {
  if (runtime.platformWorker) return
  let busy = false
  runtime.platformWorker = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await drain()
    } catch {
      console.error('Delivery worker could not read the outbox')
    } finally {
      busy = false
    }
  }, 30000)
  runtime.platformWorker.unref()
}

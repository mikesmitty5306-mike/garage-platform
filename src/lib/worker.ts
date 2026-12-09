import { expireCoachAccess } from './entitlements'
import { drain } from './outbox'
const runtime = globalThis as typeof globalThis & { platformWorker?: NodeJS.Timeout }
export function startDeliveries() {
  if (runtime.platformWorker) return
  let busy = false
  runtime.platformWorker = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await expireCoachAccess()
      await drain()
    } catch {
      console.error('Access and delivery worker could not complete its check')
    } finally {
      busy = false
    }
  }, 30000)
  runtime.platformWorker.unref()
}

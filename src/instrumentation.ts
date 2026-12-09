export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const { missingEnvironment } = await import('./lib/startup')
    const missing = missingEnvironment()
    if (missing.length)
      console.warn('Missing required environment variables: ' + missing.join(', '))
    if (process.env.DATABASE_URL) {
      const { startDeliveries } = await import('./lib/worker')
      startDeliveries()
    }
  }
}

import { products, priceEnv } from '../products.config'
import { mockMode } from './config'

export function missingEnvironment() {
  const names = [
    'DATABASE_URL',
    'APP_URL',
    'AUTH_URL',
    'AUTH_SECRET',
    'OIDC_PRIVATE_KEY',
    'ADMIN_EMAILS',
  ]
  if (!mockMode()) {
    names.push(
      'STAGING_MODE',
      'STRIPE_SECRET_KEY',
      'STRIPE_WEBHOOK_SECRET',
      'AUTH_RESEND_KEY',
      'EMAIL_FROM',
      'COACH_INTAKE_EMAIL',
    )
    for (const product of products.filter((p) => p.status === 'live')) {
      names.push(priceEnv(product.key, 'month'))
      if (product.key === 'coach-db') names.push('COACH_DB_URL')
      if (product.key === 'training') names.push('TRAINING_APP_URL')
    }
  }
  if (process.env.COACH_DB_API_URL?.trim() || process.env.COACH_DB_PROVISIONING_SECRET?.trim())
    names.push('COACH_DB_API_URL', 'COACH_DB_PROVISIONING_SECRET')
  return names.filter((name) => !process.env[name]?.trim())
}

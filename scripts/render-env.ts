import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { plansFor, priceEnv, products } from '../src/products.config'

function input(name: string) {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`Set ${name} in the environment`)
  if (/[\r\n]/.test(value)) throw new Error(`${name} must be a single line`)
  return value
}

function readPrices() {
  const source = 'STRIPE-SETUP-OUTPUT.txt'
  const lines = readFileSync(source, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
  const prices: Record<string, string> = {}
  for (const product of products) {
    for (const { interval } of plansFor(product)) {
      const name = priceEnv(product.key, interval)
      const matches = lines.filter((line) => line.startsWith(name + '='))
      const value = matches[0]?.slice(name.length + 1)
      if (matches.length !== 1 || !value || !/^price_[A-Za-z0-9_]+$/.test(value))
        throw new Error(`Expected one valid ${name} assignment in ${source}`)
      prices[name] = value
    }
  }
  return prices
}

function dotenvValue(name: string, value: string) {
  if (value === value.trim() && !/[#'"`]/.test(value)) return value
  for (const quote of ["'", '"', '`']) {
    if (!value.includes(quote)) return quote + value + quote
  }
  throw new Error(`Cannot quote ${name} as a single .env value`)
}

function main() {
  const stripe = input('STRIPE_SECRET_KEY')
  if (!stripe.startsWith('sk_test_')) throw new Error('STRIPE_SECRET_KEY must start with sk_test_')
  const resend = input('RESEND_API_KEY')
  const owner = input('OWNER_EMAIL')
  const prices = readPrices()
  const site = 'https://REPLACE-WITH-RENDER-URL'
  const placeholders = {
    APP_URL: site,
    AUTH_URL: site,
    COACH_DB_URL: 'https://REPLACE-WITH-COACH-DATABASE-URL',
    STRIPE_WEBHOOK_SECRET: 'REPLACE-AFTER-WEBHOOK',
  }
  const secret = () => randomBytes(32).toString('base64url')
  const pem = generateKeyPairSync('rsa', { modulusLength: 3072 })
    .privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    })
    .toString()
  const variables = {
    STAGING_MODE: 'true',
    ...placeholders,
    ADMIN_EMAILS: owner,
    COACH_INTAKE_EMAIL: owner,
    EMAIL_FROM: 'onboarding@resend.dev',
    AUTH_RESEND_KEY: resend,
    STRIPE_SECRET_KEY: stripe,
    ...prices,
    AUTH_SECRET: secret(),
    COACH_SIGNING_SECRET: secret(),
    INVITE_API_TOKEN: secret(),
    COACH_DB_API_URL: '',
    COACH_DB_PROVISIONING_SECRET: '',
    TRAINING_WEBHOOK_SECRET: secret(),
    OIDC_PRIVATE_KEY: pem.trimEnd().replaceAll('\n', '\\n'),
  }

  const contents = Object.entries(variables)
    .map(([name, value]) => name + '=' + dotenvValue(name, value) + '\n')
    .join('')
  // Publish only a complete, owner-readable file, including on repeated runs.
  const temporary = '.env.render-' + randomUUID()
  try {
    writeFileSync(temporary, contents, { mode: 0o600, flag: 'wx' })
    renameSync(temporary, 'render.env')
  } finally {
    rmSync(temporary, { force: true })
  }
  for (const name of Object.keys(variables))
    console.log(name + (Object.hasOwn(placeholders, name) ? ' (placeholder)' : ''))
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not write render.env')
  process.exitCode = 1
}

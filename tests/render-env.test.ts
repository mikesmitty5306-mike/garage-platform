import { spawnSync } from 'node:child_process'
import { createPrivateKey } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { importPKCS8 } from 'jose'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { handleStripe, stripeClient } from '../src/lib/billing'

const loadModule = createRequire(import.meta.url)
const script = resolve('scripts/render-env.ts')
const inputs = {
  STRIPE_SECRET_KEY: 'sk_test_fixture',
  RESEND_API_KEY: 'resend-fixture',
  OWNER_EMAIL: 'owner#test@example.test',
}
const prices = {
  STRIPE_PRICE_THROWING_MONTH: 'price_throwing',
  STRIPE_PRICE_STRENGTH_TRAINING_MONTH: 'price_strength',
  STRIPE_PRICE_REMOTE_COACHING_MONTH: 'price_remote',
  STRIPE_PRICE_TRAINING_MONTH: 'price_training',
  STRIPE_PRICE_COACH_DB_MONTH: 'price_coach',
}
const priceFile = 'STRIPE-SETUP-OUTPUT.txt'
const catalog = ['> npm output', '', ...Object.entries(prices).map(([k, v]) => k + '=' + v)].join(
  '\r\n',
)
let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'render-env-'))
  writeFileSync(join(dir, priceFile), catalog)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function run(overrides: Record<string, string | undefined> = {}) {
  return spawnSync(process.execPath, ['--import', loadModule.resolve('tsx'), script], {
    cwd: dir,
    env: { NODE_ENV: 'test', PATH: process.env.PATH, ...inputs, ...overrides },
    encoding: 'utf8',
  })
}
test('writes a private Render import with all and only the web service prompts', async () => {
  const { status, stdout, stderr } = run()
  expect(status).toBe(0)
  expect(stderr.length).toBe(0)
  const file = join(dir, 'render.env')
  expect(statSync(file).mode & 0o777).toBe(0o600)
  const env = parseEnv(readFileSync(file, 'utf8'))
  const blueprint = loadModule('js-yaml').load(readFileSync('render.yaml', 'utf8')) as {
    services: { name: string; envVars: { key?: string; sync?: boolean }[] }[]
  }
  const web = blueprint.services.find((s) => s.name === 'performance-web')!
  const prompts = web.envVars.filter((v) => v.sync === false).map((v) => v.key)
  expect(Object.keys(env).sort()).toEqual(prompts.sort())
  const placeholders = {
    APP_URL: 'https://REPLACE-WITH-RENDER-URL',
    AUTH_URL: 'https://REPLACE-WITH-RENDER-URL',
    COACH_DB_URL: 'https://REPLACE-WITH-COACH-DATABASE-URL',
    STRIPE_WEBHOOK_SECRET: 'REPLACE-AFTER-WEBHOOK',
  }
  for (const [key, expected] of Object.entries({
    STAGING_MODE: 'true',
    COACH_DB_API_URL: '',
    COACH_DB_PROVISIONING_SECRET: '',
    ADMIN_EMAILS: inputs.OWNER_EMAIL,
    COACH_INTAKE_EMAIL: inputs.OWNER_EMAIL,
    AUTH_RESEND_KEY: inputs.RESEND_API_KEY,
    EMAIL_FROM: 'onboarding@resend.dev',
    STRIPE_SECRET_KEY: inputs.STRIPE_SECRET_KEY,
    ...placeholders,
    ...prices,
  }))
    expect(env[key] === expected, key).toBe(true)
  const expectedLog = Object.keys(env).map(
    (name) => name + (Object.hasOwn(placeholders, name) ? ' (placeholder)' : ''),
  )
  expect(stdout.trimEnd().split('\n').sort().join('\n') === expectedLog.sort().join('\n')).toBe(
    true,
  )

  const keys = [
    'AUTH_SECRET',
    'COACH_SIGNING_SECRET',
    'TRAINING_WEBHOOK_SECRET',
    'INVITE_API_TOKEN',
  ]
  expect(new Set(keys.map((k) => env[k])).size).toBe(keys.length)
  for (const k of keys)
    expect(Buffer.from(env[k]!, 'base64url').length, k).toBeGreaterThanOrEqual(32)
  const pem = env.OIDC_PRIVATE_KEY!.replaceAll('\\n', '\n')
  await importPKCS8(pem, 'RS256')
  expect(createPrivateKey(pem).asymmetricKeyDetails?.modulusLength).toBeGreaterThanOrEqual(2048)
  expect(run().status).toBe(0)
  const next = parseEnv(readFileSync(file, 'utf8'))
  for (const k of [...keys, 'OIDC_PRIVATE_KEY']) expect(next[k] !== env[k], k).toBe(true)
})

test.each(Object.keys(inputs))('requires %s', (name) => {
  const result = run({ [name]: undefined })
  expect(result.status).toBe(1)
  expect(result.stderr.trim() === 'Set ' + name + ' in the environment').toBe(true)
  expect(existsSync(join(dir, 'render.env'))).toBe(false)
})

test.each(['sk_live_fixture', 'rk_test_fixture'])('rejects an unsupported Stripe key', (key) => {
  const result = run({ STRIPE_SECRET_KEY: key })
  expect(result.status).toBe(1)
  expect(result.stderr.trim() === 'STRIPE_SECRET_KEY must start with sk_test_').toBe(true)
  expect(result.stdout.length).toBe(0)
})

test.each([
  catalog.replace('STRIPE_PRICE_THROWING_MONTH', 'OMITTED'),
  catalog.replace('price_throwing', 'invalid'),
  catalog + '\nSTRIPE_PRICE_THROWING_MONTH=price_duplicate',
])('rejects an incomplete or ambiguous catalog before replacing render.env', (invalid) => {
  writeFileSync(join(dir, priceFile), invalid)
  const file = join(dir, 'render.env')
  writeFileSync(file, 'previous file')
  const result = run()
  expect(result.status).toBe(1)
  expect(result.stderr.includes('STRIPE_PRICE_THROWING_MONTH')).toBe(true)
  expect(result.stdout.length).toBe(0)
  expect(readFileSync(file, 'utf8') === 'previous file').toBe(true)
})

test('hosted staging requires a Stripe test key and a configured webhook secret', async () => {
  vi.stubEnv('STAGING_MODE', 'true')
  try {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_fixture')
    expect(() => stripeClient()).toThrow('STRIPE_SECRET_KEY must start with sk_test_')
    vi.stubEnv('STRIPE_SECRET_KEY', inputs.STRIPE_SECRET_KEY)
    await expect(handleStripe('', '', stripeClient(), 'REPLACE-AFTER-WEBHOOK')).rejects.toThrow(
      'Configure STRIPE_WEBHOOK_SECRET',
    )
  } finally {
    vi.unstubAllEnvs()
  }
})

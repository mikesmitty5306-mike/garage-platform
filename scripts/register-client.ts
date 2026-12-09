import { db } from '../src/lib/db'
import { scopes } from '../src/lib/oidc'
import { readFileSync } from 'node:fs'
import { mockMode } from '../src/lib/config'
type Entry = {
  id: string
  type: 'web' | 'mobile'
  redirectUris: string[]
  allowedScopes: string[]
  webhookUrl?: string
  webhookSecretEnv?: string
}
async function main() {
  const entry: Entry = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  if (
    !/^[a-z0-9-]{1,100}$/.test(entry.id) ||
    !['web', 'mobile'].includes(entry.type) ||
    !Array.isArray(entry.redirectUris) ||
    !entry.redirectUris.length ||
    !Array.isArray(entry.allowedScopes) ||
    !entry.allowedScopes.includes('openid') ||
    entry.allowedScopes.some((s) => !scopes.includes(s))
  )
    throw Error('Invalid client ID, type, redirects or scopes')
  for (const uri of entry.redirectUris) {
    const u = new URL(uri)
    const local =
      mockMode() && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)
    const native = entry.type === 'mobile' && /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+:$/.test(u.protocol)
    if (
      (u.protocol !== 'https:' && !native && !local) ||
      u.hash ||
      u.username ||
      u.password ||
      uri.includes('*')
    )
      throw Error('Invalid registered redirect URI')
  }
  if (entry.webhookUrl || entry.webhookSecretEnv) {
    if (
      !entry.webhookUrl ||
      new URL(entry.webhookUrl).protocol !== 'https:' ||
      !entry.webhookSecretEnv ||
      !/^APP_[A-Z0-9_]+_WEBHOOK_SECRET$|^TRAINING_WEBHOOK_SECRET$/.test(entry.webhookSecretEnv)
    )
      throw Error('Supply an HTTPS webhook and a dedicated app secret variable')
  }
  const data = {
    type: entry.type,
    redirectUris: entry.redirectUris,
    allowedScopes: entry.allowedScopes,
    webhookUrl: entry.webhookUrl || null,
    webhookSecretEnv: entry.webhookSecretEnv || null,
  }
  await db.appClient.upsert({
    where: { id: entry.id },
    create: { id: entry.id, ...data },
    update: data,
  })
  console.log('Registered ' + entry.id)
}
main()
  .catch(() => {
    console.error('Client registration failed')
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())

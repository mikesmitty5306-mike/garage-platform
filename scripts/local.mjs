import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
const testing = process.argv[2] === 'test'
const directory = resolve('.local')
mkdirSync(directory, { recursive: true, mode: 0o700 })
function secrets() {
  return {
    AUTH_SECRET: randomBytes(48).toString('base64url'),
    OIDC_PRIVATE_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    }),
  }
}
const localSecrets = secrets()
const pg = await PGlite.create(testing ? 'memory://' : resolve(directory, 'database'))
await pg.exec('CREATE TABLE IF NOT EXISTS local_migrations (name text PRIMARY KEY)')
for (const entry of readdirSync('prisma/migrations', { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name))) {
  if (!(await pg.query('SELECT 1 FROM local_migrations WHERE name=$1', [entry.name])).rows.length) {
    await pg.transaction(async (tx) => {
      await tx.exec(readFileSync('prisma/migrations/' + entry.name + '/migration.sql', 'utf8'))
      await tx.query('INSERT INTO local_migrations VALUES ($1)', [entry.name])
    })
  }
}
const socket = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1', maxConnections: 24 })
await socket.start()
const port = testing ? process.env.TEST_PORT || '3197' : process.env.PORT || '3000'
const appUrl = 'http://localhost:' + port
const env = {
  ...process.env,
  ...localSecrets,
  APP_URL: appUrl,
  AUTH_URL: appUrl,
  AUTH_TRUST_HOST: 'true',
  PLATFORM_LOCAL: '1',
  NODE_ENV: testing ? 'test' : 'development',
  DATABASE_URL:
    'postgresql://postgres@' +
    socket.getServerConn() +
    '/postgres?connection_limit=1&sslmode=disable',
  WATCHPACK_POLLING: 'true',
  NEXT_TELEMETRY_DISABLED: '1',
  ADMIN_EMAILS: testing ? 'admin@example.test,accessibility@example.test' : 'admin@example.test',
  PYTHONDONTWRITEBYTECODE: '1',
  NEXT_DIST_DIR: testing ? '.local/test-next' : '.next',
  ...(testing ? { COACH_DB_API_URL: '', COACH_DB_PROVISIONING_SECRET: '' } : {}),
  STRIPE_SECRET_KEY: '',
  AUTH_RESEND_KEY: '',
}
const children = new Set()
function launch(command, args) {
  const child = spawn(command, args, { env, stdio: 'inherit' })
  children.add(child)
  const done = new Promise((ok, bad) => {
    child.once('error', bad)
    child.once('exit', (code, signal) => {
      children.delete(child)
      if (code === 0 || signal === 'SIGTERM') ok()
      else bad(Error(command + ' exited ' + code))
    })
  })
  return { child, done }
}
const bin = (name) => resolve('node_modules/.bin', name)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    for (const child of children) child.kill('SIGTERM')
  })
try {
  await launch(bin('tsx'), ['scripts/seed.ts']).done
  if (testing) {
    await launch(process.execPath, ['scripts/python-test.mjs']).done
    // The integration suite drives these routes over HTTP with a database-backed session.
    const site = launch(bin('next'), ['dev', '-H', '127.0.0.1', '-p', port])
    try {
      let ready = false
      for (let i = 0; i < 100 && !ready; i++) {
        await new Promise((r) => setTimeout(r, 300))
        ready = await fetch('http://127.0.0.1:' + port + '/.well-known/openid-configuration')
          .then((r) => r.ok)
          .catch(() => false)
        if (site.child.exitCode !== null) throw Error('Test website failed to start')
      }
      if (!ready) throw Error('Test website did not become ready')
      await launch(bin('vitest'), ['run']).done
    } finally {
      site.child.kill('SIGTERM')
      await site.done
    }
  } else {
    console.log('Local demo at ' + appUrl + ' — email and billing are simulated.')
    await launch(bin('next'), ['dev', '-H', '127.0.0.1', '-p', port]).done
  }
} finally {
  for (const child of children) child.kill('SIGTERM')
  await socket.stop()
  await pg.close()
}

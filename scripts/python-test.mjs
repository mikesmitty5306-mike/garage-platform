import { spawnSync } from 'node:child_process'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
const python = resolve('.local/python/bin/python')
mkdirSync('.local/tmp', { recursive: true })
const env = {
  ...process.env,
  TMPDIR: resolve('.local/tmp'),
  PIP_CACHE_DIR: resolve('.local/pip-cache'),
  PIP_DISABLE_PIP_VERSION_CHECK: '1',
}
function run(command, args) {
  const r = spawnSync(command, args, { env, stdio: 'inherit' })
  if (r.status !== 0) throw Error('Python SDK setup or test failed')
}
if (!existsSync(python)) run('python3', ['-m', 'venv', '.local/python'])
if (spawnSync(python, ['-c', 'import jwt, cryptography'], { env }).status !== 0)
  run(python, ['-m', 'pip', 'install', '--only-binary=:all:', 'PyJWT[crypto]>=2.10.1,<3'])
run(python, ['-m', 'unittest', 'discover', '-s', 'packages/platform-sdk-python', '-v'])

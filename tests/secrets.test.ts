import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect } from 'vitest'
test('distributable project files contain no provider secrets or private keys', () => {
  const findings: string[] = []
  const excluded = new Set(['node_modules', '.git', '.local', '.next', '.npm-cache', '__pycache__'])
  function scan(dir: string) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, item.name)
      if (
        excluded.has(item.name) ||
        file === 'render.env' ||
        item.name.endsWith('.log') ||
        item.name.endsWith('.tsbuildinfo') ||
        (item.name.startsWith('.env') && item.name !== '.env.example')
      )
        continue
      if (item.isDirectory()) {
        scan(file)
        continue
      }
      if (!item.isFile() || /\.(woff2|jpg|png|ico)$/.test(file)) continue
      const body = readFileSync(file, 'utf8')
      if (
        /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,}|re_[A-Za-z0-9_]{22,}|-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(
          body,
        )
      )
        findings.push(file)
    }
  }
  scan('.')
  expect(findings).toEqual([])
})

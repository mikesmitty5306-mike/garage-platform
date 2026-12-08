import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'
import { products } from '../src/products.config'

export const forbidden =
  /!|\b(?:elite|best|unleash|dominate|transform|next[\s-]+level|freak|track|running|sprint(?:er|ing)?)\b/i
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  )
}
test('content files, configured copy and page text follow the copy rules', () => {
  for (const dir of ['content', 'src/content'].filter(existsSync))
    for (const file of files(dir)) expect(readFileSync(file, 'utf8'), file).not.toMatch(forbidden)
  for (const product of products)
    for (const key of [
      'name',
      'audience',
      'description',
      'who',
      'requirements',
      'includes',
      'process',
    ] as const)
      expect(product[key], product.key + '.' + key).not.toMatch(forbidden)

  for (const file of [...files('src/app'), ...files('src/components')].filter((file) =>
    file.endsWith('.tsx'),
  )) {
    const doc = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    )
    function inspect(node: ts.Node) {
      if (
        ts.isJsxText(node) ||
        ts.isStringLiteralLike(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      )
        expect(node.text, file).not.toMatch(forbidden)
      ts.forEachChild(node, inspect)
    }
    inspect(doc)
  }
})

test('Throwing describes the duration and coaching without specifying a venue', () => {
  const throwing = products.find((p) => p.key === 'throwing')!
  expect(throwing.description).toBe('A one-month throwing program with 1-on-1 coaching.')
  expect(
    [
      throwing.description,
      throwing.requirements,
      throwing.who,
      throwing.includes,
      throwing.process,
      throwing.audience,
    ].join(' '),
  ).not.toMatch(/garage|in[- ]person|on[- ]site|facility|venue/i)
})

test('Coach Database uses assessment data supplied by the coach', () => {
  const database = products.find((p) => p.key === 'coach-db')!
  expect(database.description).toContain('their own athletes’ assessment data')
  expect(database.requirements).toBe('Enter or import your own athletes’ assessment data.')
  expect(database.includes).toBe(
    'Data storage and statistical analysis of your own assessment data.',
  )
})

test('remote subscriptions identify the program author, price and coach contact', () => {
  expect(products.find((p) => p.key === 'training')).toMatchObject({
    name: 'Remote Training',
    monthly: 150,
    description:
      'An individualised program built by the trainer. No direct contact with the trainer.',
  })
  expect(products.find((p) => p.key === 'remote-coaching')).toMatchObject({
    name: 'Remote Training 1-on-1',
    monthly: 200,
    description:
      'An individualised program built by the trainer, plus direct contact with the trainer.',
  })
})

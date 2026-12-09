import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import axe from 'axe-core'
import { JSDOM } from 'jsdom'
import postcss from 'postcss'
import { beforeAll, afterAll, expect, test } from 'vitest'
import { db } from '../src/lib/db'
import { products } from '../src/products.config'

const width = 375
const css = postcss.parse(readFileSync('src/theme/tokens.css', 'utf8'))
// jsdom has no layout viewport. Apply this stylesheet's phone breakpoints explicitly.
css.walkAtRules('media', (rule) => {
  const limit = /^\(max-width:\s*(\d+)px\)$/.exec(rule.params)
  if (rule.nodes && limit && width <= Number(limit[1])) rule.replaceWith(...rule.nodes)
  else rule.remove()
})
const phoneStyles = css.toString()
const token = randomUUID()
const email = 'accessibility@example.test'
beforeAll(async () => {
  await db.user.create({
    data: {
      email,
      roles: ['admin'],
      sessions: { create: { sessionToken: token, expires: new Date(Date.now() + 3600000) } },
      subscriptions: {
        create: { source: 'stripe', externalId: token, productKey: 'throwing', status: 'active' },
      },
    },
  })
})
afterAll(async () => {
  await db.subscription.deleteMany({ where: { source: 'stripe', externalId: token } })
  await db.user.delete({ where: { email } })
  await db.$disconnect()
})

const publicPages = [
  '/',
  '/products',
  ...products.filter((p) => p.status !== 'hidden').map((p) => '/products/' + p.key),
  '/pricing',
  '/about',
  '/signin',
  '/signin/inbox',
  '/signin/error',
  '/terms',
  '/privacy',
  '/refunds',
]
const accountPages = [
  '/account',
  '/dashboard',
  '/intake/throwing',
  '/admin',
  '/admin/intakes',
  '/admin/coach-database',
]

test.each([...publicPages, ...accountPages])('server HTML and 375px CSS on %s', async (path) => {
  const url = new URL(path, process.env.APP_URL)
  const response = await fetch(url, {
    redirect: 'manual',
    headers: accountPages.includes(path) ? { cookie: 'authjs.session-token=' + token } : {},
  })
  expect(response.status).toBe(200)
  const dom = new JSDOM(await response.text(), { url: url.href, runScripts: 'outside-only' })
  const { window } = dom
  try {
    const doc = window.document
    const styles = doc.createElement('style')
    styles.textContent = phoneStyles
    doc.head.appendChild(styles)
    const style = (el: Element) => window.getComputedStyle(el)
    expect(style(doc.querySelector('.desktop-nav')!).display).toBe('none')
    const menu = doc.querySelector('details.mobile-menu')!
    expect(style(menu).display).toBe('block')
    expect(menu.hasAttribute('open')).toBe(false)
    menu.setAttribute('open', '')
    for (const el of doc.querySelectorAll(
      'a[href], button, summary, input:not([type="hidden"]), select, textarea',
    )) {
      const sizing = style(el)
      expect(parseFloat(sizing.minHeight), el.tagName + ' minimum height').toBeGreaterThanOrEqual(
        44,
      )
      expect(parseFloat(sizing.minWidth), el.tagName + ' minimum width').toBeGreaterThanOrEqual(44)
    }
    if (path === '/pricing')
      expect(style(doc.querySelector('.aud-grid')!).gridTemplateColumns).toBe('minmax(0, 1fr)')
    for (const table of doc.querySelectorAll('table'))
      expect(style(table.parentElement!).overflowX).toBe('auto')
    // jsdom has no canvas backend for axe's optional font measurement.
    window.HTMLCanvasElement.prototype.getContext = () => null
    window.eval(axe.source)
    const result = await (window.axe as typeof axe).run(doc, {
      // Pixel contrast needs a rendering engine.
      rules: { 'color-contrast': { enabled: false } },
    })
    expect(
      result.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
    ).toEqual([])
  } finally {
    window.close()
  }
})

import { get, type IncomingMessage } from 'node:http'
import { test, expect } from 'vitest'
import { load } from 'cheerio'
import { db } from '../src/lib/db'
import { brand } from '../src/content/brand'
import { products } from '../src/products.config'
const origin = process.env.APP_URL!
function client() {
  const jar = new Map<string, string>()
  async function request(path: string, init: RequestInit = {}) {
    const url = new URL(path, origin)
    if (url.origin !== origin) throw Error('Unexpected external redirect')
    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: { cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '), ...init.headers },
    })
    if (response.headers.get('content-type')?.includes('text/html') && response.ok) {
      const $ = load(await response.clone().text())
      $('script, style, template, [hidden]').remove()
      expect($('body').text(), path).not.toMatch(
        /!|\b(?:elite|best|unleash|dominate|transform|next[\s-]+level|freak)\b/i,
      )
    }
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0],
        sep = pair.indexOf('=')
      jar.set(pair.slice(0, sep), pair.slice(sep + 1))
    }
    return response
  }
  async function form(
    path: string,
    button: string,
    fields: Record<string, string> = {},
    rowEmail?: string,
  ) {
    const html = await request(path).then((r) => r.text()),
      $ = load(html)
    const f = $('form')
      .filter(
        (_, e) =>
          $(e).find('button').text().trim() === button &&
          (!rowEmail || $(e).closest('tr').text().includes(rowEmail)),
      )
      .first()
    expect(f.length, 'Form ' + button + ' on ' + path).toBe(1)
    const body = new FormData()
    f.find('input[type=hidden]').each((_, e) => {
      body.append($(e).attr('name')!, ($(e).val() as string) || '')
    })
    for (const [k, v] of Object.entries(fields)) body.set(k, v)
    return request(f.attr('action') || path, { method: 'POST', headers: { origin }, body })
  }
  async function login(email: string) {
    const sent = await form('/signin', 'Send sign-in link', { email })
    expect([303, 302]).toContain(sent.status)
    const inbox = await request('/signin/inbox').then((r) => r.text())
    const $ = load(inbox),
      link = $('a')
        .filter((_, a) => $(a).text() === 'Open sign-in link')
        .attr('href')
    expect(link, 'local browser-bound inbox has magic link').toBeTruthy()
    const callback = await request(link!)
    expect(callback.status).toBe(302)
    expect(jar.get('authjs.session-token')).toBeTruthy()
  }
  return { request, form, login }
}
test('website forms complete local magic link, purchase, account update and cancellation', async () => {
  const c = client()
  await c.login('site-test@example.test')
  const checkout = await c.form('/pricing', 'Subscribe', {
    plan: 'coach-db-month',
    name: 'Subscriber Name',
  })
  expect(checkout.headers.get('location')).toContain('/demo/checkout')
  const confirmed = await c.form(checkout.headers.get('location')!, 'Confirm demo purchase')
  expect(confirmed.headers.get('location')).toBe('/dashboard?checkout=complete')
  const email = 'site-test@example.test'
  const dashboard = async () => load(await c.request('/dashboard').then((r) => r.text()))('main')
  expect((await dashboard()).text()).toContain(
    'Access being set up. You will receive an invitation by email.',
  )
  expect((await dashboard()).find('a[href="/open/coach-db"]')).toHaveLength(0)
  expect((await c.request('/open/coach-db')).status).toBe(403)
  const admin = client()
  await admin.login('admin@example.test')
  const task = async () =>
    load(await admin.request('/admin').then((r) => r.text()))('#coach-database tr').filter(
      (_, row) => load(row).text().includes(email),
    )
  expect((await task()).text()).toContain('pending')
  await admin.form('/admin', 'Account created', {}, email)
  expect((await task()).text()).toContain('active')
  expect((await dashboard()).find('a[href="/open/coach-db"]').text()).toBe('Open Coach Database')
  expect(await c.request('/open/coach-db').then((r) => r.headers.get('location'))).toContain(
    '/demo/database',
  )
  const account = await c.form('/account', 'Save profile', {
    name: 'Local Coach',
    sport: 'Baseball',
    role: 'coach',
  })
  expect(account.headers.get('location')).toBe('/account?saved=1')
  expect(await c.request('/account').then((r) => r.text())).toContain('Local Coach')
  expect((await c.request('/admin/waitlist.csv')).status).toBe(403)
  expect((await c.form('/dashboard', 'Manage billing')).headers.get('location')).toBe(
    '/demo/billing',
  )
  await c.form('/demo/billing', 'Cancel demo subscription')
  expect((await dashboard()).find('a[href="/open/coach-db"]')).toHaveLength(0)
  expect((await task()).text()).toContain('to remove')
  await admin.form('/admin', 'Account removed', {}, email)
  expect(await task()).toHaveLength(0)
  expect((await c.request('/open/coach-db')).status).toBe(403)
})
test('hidden products, waitlist signup, staff grant and CSV are enforced through the website', async () => {
  const c = client()
  expect((await c.request('/products/mocap')).status).toBe(404)
  expect(
    (
      await c.form('/products/training', 'Join waitlist', { email: 'waitlist@example.test' })
    ).headers.get('location'),
  ).toContain('joined')
  expect((await c.request('/admin')).headers.get('location')).toContain('/signin')
  await c.login('admin@example.test')
  const grant = await c.form('/admin', 'Update access', {
    product: 'training',
    email: 'coach@example.test',
    operation: 'grant',
  })
  expect(grant.headers.get('location')).toBe('/admin?notice=saved')
  expect(await c.request('/admin/waitlist.csv').then((r) => r.text())).toContain(
    'waitlist@example.test',
  )
  const row = await db.user.findUniqueOrThrow({ where: { email: 'coach@example.test' } })
  expect(
    await db.entitlement.findFirst({
      where: { userId: row.id, productKey: 'training', active: true },
    }),
  ).toBeTruthy()
})
test('marketing pages, legal labels, monthly prices and security headers', async () => {
  const { request } = client()
  for (const path of [
    '/',
    '/products',
    ...products.filter((p) => p.status !== 'hidden').map((p) => '/products/' + p.key),
    '/about',
    '/signin',
    '/signin/error',
    '/signin/inbox',
    '/pricing?interval=year',
    '/terms',
    '/privacy',
    '/refunds',
  ]) {
    const r = await request(path)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    const $ = load(await r.text())
    expect($('h1')).toHaveLength(1)
    if (path === '/' || path === '/products' || path.startsWith('/pricing'))
      expect(
        $('main p')
          .map((_, el) => $(el).text())
          .get(),
      ).toContain(
        'Remote Training has no direct contact with the trainer. Remote Training 1-on-1 includes direct contact with the trainer.',
      )
    if (path === '/' || path === '/products' || path.startsWith('/pricing')) {
      const cards = $('main article')
      expect(cards).toHaveLength(5)
      cards.each((_, card) => {
        const photo = $(card).find('img.product-photo')
        const product = products.find((p) => $(card).find('h2, h3').text() === p.name)!
        expect(photo.attr('alt')).toBe(product.photoAlt)
        expect(photo.attr('src')).toContain(
          encodeURIComponent('/brand/photos/products/' + product.photo + '.webp'),
        )
      })
    }
    if (path === '/about') {
      expect($('h1').text()).toBe('Michael Smith')
      expect(
        $('.credentials li')
          .map((_, li) => $(li).text())
          .get(),
      ).toEqual(brand.certifications)
    } else expect($('main').text()).not.toContain('Michael Smith')
    if (path === '/products/coach-db') {
      expect($('figure img').attr('alt')).toBe(
        "Example Coach Database chart: one athlete's vertical jump results over time compared with the population mean and one standard deviation above and below.",
      )
      expect($('figcaption').text()).toBe(
        "Example output: an athlete's results compared with the population mean and standard deviation.",
      )
    }
    if (path.startsWith('/products/')) {
      const product = products.find((p) => path === '/products/' + p.key)!
      expect($('img.product-photo').attr('alt')).toBe(product.photoAlt)
      expect($('img.product-photo').attr('src')).toContain(
        encodeURIComponent('/brand/photos/products/' + product.photo + '.webp'),
      )
      expect($('figure.database-chart')).toHaveLength(product.key === 'coach-db' ? 1 : 0)
      expect($('h1').text()).toBe(product.name)
      expect($('meta[name=description]').attr('content')).toBe(product.description)
      expect($('main section p').first().text()).toBe(product.description)
      expect(
        $('main h2')
          .map((_, el) => $(el).text())
          .get(),
      ).toEqual([
        'What it is',
        "Who it's for",
        'Requirements',
        "What's included",
        'How it works',
        'Price',
      ])
    }
    if (path.startsWith('/pricing')) {
      expect(
        $('main article h2')
          .map((_, el) => $(el).text())
          .get(),
      ).toEqual([
        'Throwing',
        'Strength Training',
        'Remote Training 1-on-1',
        'Remote Training',
        'Coach Database',
      ])
      expect(
        $('.price strong')
          .map((_, el) => $(el).text())
          .get(),
      ).toEqual(['$200', '$300', '$200', '$150', '$100'])
      expect(
        $('form input[name=plan]')
          .map((_, el) => $(el).val())
          .get(),
      ).toEqual([
        'throwing-month',
        'strength-training-month',
        'remote-coaching-month',
        'coach-db-month',
      ])
      expect($('#training').text()).toContain('Coming soon')
      expect($('#training a').last().text()).toBe('Join waitlist')
      expect($('main').text()).not.toMatch(/year|annual/i)
    }
    if (['/terms', '/privacy', '/refunds'].includes(path))
      expect($('main').text()).toContain('Draft pending owner review')
  }
})

test('coaching checkout stores one intake, notifies the coach and grants no app access', async () => {
  const c = client()
  await c.login('coaching-intake@example.test')
  const path = '/intake/throwing'
  const getMain = async (route: string) =>
    load(await c.request(route).then((r) => r.text()))('main').text()
  expect(await getMain(path)).toContain('Intake opens when')
  const checkout = await c.form('/products/throwing', 'Subscribe')
  const purchase = await c.form(checkout.headers.get('location')!, 'Confirm demo purchase')
  expect(purchase.headers.get('location')).toBe(path)
  expect(await getMain('/dashboard')).toContain('Start intake')
  const details = {
    name: 'Test Intake Customer',
    sport: 'Baseball',
    position: 'Pitcher',
    age: '19',
    goals: 'Plan throwing sessions',
    injuries: 'None',
    availability: 'Monday afternoons',
  }
  const invalid = await c.form(path, 'Submit intake', { ...details, age: '0' })
  expect(invalid.headers.get('location')).toContain('invalid')
  const responses = await Promise.all([
    c.form(path, 'Submit intake', details),
    c.form(path, 'Submit intake', details),
  ])
  expect(responses.map((r) => r.headers.get('location'))).toEqual([
    path + '?notice=saved',
    path + '?notice=saved',
  ])
  const user = await db.user.findUniqueOrThrow({ where: { email: 'coaching-intake@example.test' } })
  const sub = await db.subscription.findFirstOrThrow({
    where: { userId: user.id },
    include: { intake: true },
  })
  expect(sub.intake).toMatchObject({ ...details, age: 19 })
  expect(await db.entitlement.count({ where: { userId: user.id } })).toBe(0)
  const emails = await db.delivery.findMany({
    where: { target: 'coach-email', payload: { path: ['subscriptionId'], equals: sub.id } },
  })
  expect(emails).toHaveLength(1)
  expect(emails[0].deliveredAt).toBeTruthy()
  expect(await getMain(path)).toContain('Intake submitted')
  expect((await c.request('/admin')).headers.get('location')).toContain('/dashboard')
  const admin = client()
  await admin.login('admin@example.test')
  const adminText = load(await admin.request('/admin').then((r) => r.text()))('main').text()
  expect(adminText).toContain(details.name)
  expect(adminText).toContain(details.availability)
})

test('www redirects permanently to the production origin with path and query', async () => {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(
      origin + '/products/coach-db?from=home',
      { headers: { host: 'www.garagetraining.net' } },
      resolve,
    ).on('error', reject)
  })
  response.resume()
  expect(response.statusCode).toBe(308)
  expect(response.headers.location).toBe('https://garagetraining.net/products/coach-db?from=home')
})

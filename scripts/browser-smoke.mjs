import { chromium } from 'playwright-core'
const url = process.env.APP_URL || 'http://localhost:3000'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
const timer = setTimeout(() => {
  console.error('Browser verification time limit')
  process.exit(1)
}, 480000)
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(45000)
  await page.goto(url)
  await page.getByRole('heading', { name: /baseball/i }).waitFor()
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    throw Error('Horizontal overflow on home')
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Email address').fill('athlete@example.test')
  await page.getByRole('button', { name: 'Send sign-in link' }).click()
  await page.getByRole('link', { name: 'Open sign-in link' }).click()
  await page.getByRole('button', { name: 'Confirm sign in' }).click()
  await page.getByRole('heading', { name: /Your dashboard/ }).waitFor()
  await page.getByRole('link', { name: 'Pricing', exact: true }).click()
  const invitationName = page.getByLabel('Name for your database invitation')
  if (await invitationName.count()) await invitationName.fill('Demo Athlete')
  await page.locator('#coach-db').getByRole('button', { name: 'Subscribe', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm demo purchase' }).click()
  await page.getByText('Access being set up. You will receive an invitation by email.').waitFor()
  await page.getByRole('button', { name: 'Manage billing' }).click()
  await page.getByRole('button', { name: 'Cancel demo subscription' }).click()
  await page.getByRole('link', { name: 'View plans' }).waitFor()
  console.log('Mobile home, magic link, dashboard, mock purchase and cancellation passed')
} finally {
  clearTimeout(timer)
  await browser.close()
}

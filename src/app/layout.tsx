import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { brand } from '@/content/brand'
import { mockMode } from '@/lib/config'
import { currentUser } from '@/lib/session'
import { Wordmark } from '@/components/ui'
import { MobileMenu } from '@/components/mobile-menu'
import { setTheme } from './actions'
import './globals.css'
import '../theme/tokens.css'
export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: { default: brand.name, template: '%s | ' + brand.name },
  description: brand.audience,
  metadataBase: new URL('https://' + brand.domain),
}
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser(),
    theme = (await cookies()).get('theme')?.value
  const navigation = (
    <nav aria-label="Main">
      <Link href="/products">Programs</Link>
      <Link href="/pricing">Pricing</Link>
      <Link href="/about">About</Link>
      <Link className="nav-account" href={user ? '/dashboard' : '/signin'}>
        {user ? 'Dashboard' : 'Sign in'}
      </Link>
    </nav>
  )
  return (
    <html lang="en" data-theme={theme}>
      <body>
        <a className="skip" href="#content">
          Skip to content
        </a>
        {mockMode() && (
          <aside className="demo-strip">
            <b>Local demo</b>
            <span>Billing and email are simulated.</span>
          </aside>
        )}
        <header className="site-head">
          <div className="wrap head-in">
            <Link href="/" aria-label={brand.name + ' home'}>
              <Wordmark />
            </Link>
            <div className="desktop-nav">{navigation}</div>
            <MobileMenu>{navigation}</MobileMenu>
          </div>
        </header>
        <main id="content">{children}</main>
        <footer>
          <div className="wrap foot">
            <div>
              <Link href="/">
                <Wordmark />
              </Link>
              <p>
                <a href={'https://' + brand.domain}>{brand.domain}</a>
                <br />
                <a href={'https://www.instagram.com/' + brand.instagram + '/'}>
                  @{brand.instagram}
                </a>
              </p>
            </div>
            <nav aria-label="Footer">
              <Link href="/terms">Terms</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/refunds">Refunds</Link>
              {user && <Link href="/account">Account</Link>}
              {user?.roles.includes('admin') && <Link href="/admin">Admin</Link>}
            </nav>
            <form action={setTheme}>
              <label className="sr-only" htmlFor="theme">
                Color theme
              </label>
              <select defaultValue={theme || ''} id="theme" name="theme">
                <option value="" disabled>
                  Theme
                </option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
              <button className="mini">Apply</button>
            </form>
          </div>
        </footer>
      </body>
    </html>
  )
}

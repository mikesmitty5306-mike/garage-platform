import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import Resend from 'next-auth/providers/resend'
import { PrismaAdapter } from '@auth/prisma-adapter'
import { cookies } from 'next/headers'
import { db } from './lib/db'
import { mockMode } from './lib/config'
import { rateLimit } from './lib/security'

import { signInEmail } from './content/email'
import { sendEmail } from './lib/email'

const email = Resend({
  apiKey: process.env.AUTH_RESEND_KEY || 'unconfigured',
  from: process.env.EMAIL_FROM || 'access@example.test',
  maxAge: 600,
  ...(mockMode()
    ? {
        async sendVerificationRequest({ identifier, url }: { identifier: string; url: string }) {
          if (!identifier.endsWith('@example.test'))
            throw new Error('Use an example.test address in local mode')
          ;(await cookies()).set('local-mail', url, {
            httpOnly: true,
            sameSite: 'strict',
            path: '/signin/inbox',
            maxAge: 600,
          })
        },
      }
    : {
        async sendVerificationRequest({ identifier, url }: { identifier: string; url: string }) {
          await sendEmail(identifier, signInEmail(url))
        },
      }),
})
export const googleEnabled = Boolean(
  !mockMode() && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
)
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: 'database' },
  trustHost: true,
  providers: [email, ...(googleEnabled ? [Google] : [])],
  pages: { signIn: '/signin', verifyRequest: '/signin/inbox', error: '/signin/error' },
  callbacks: {
    async signIn({ user, email, account, profile }) {
      if (account?.provider === 'google' && profile?.email_verified !== true) return false
      if (email?.verificationRequest)
        return (
          !!user.email &&
          (!mockMode() || user.email.endsWith('@example.test')) &&
          rateLimit('email:' + user.email.toLowerCase(), 8, 600)
        )
      return true
    },
    session({ session, user }) {
      session.user.id = user.id
      return session
    },
  },
  events: {
    async signIn({ user }) {
      const admins = (process.env.ADMIN_EMAILS || '')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
      if (user.email && admins.includes(user.email.toLowerCase()))
        await db.user.updateMany({
          where: { id: user.id, NOT: { roles: { has: 'admin' } } },
          data: { roles: { push: 'admin' } },
        })
    },
  },
})

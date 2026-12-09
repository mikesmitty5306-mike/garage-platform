import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import { db } from './lib/db'
import { mockMode, secureCookies } from './lib/config'
import { syncAdmin } from './lib/admin'
import { sessionSeconds } from './lib/email-signin'

export const googleEnabled = Boolean(
  !mockMode() && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
)
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: 'database', maxAge: sessionSeconds },
  trustHost: true,
  useSecureCookies: secureCookies(),
  providers: googleEnabled ? [Google] : [],
  pages: { signIn: '/signin', error: '/signin/error' },
  logger: {
    error() {
      console.error('Authentication request failed')
    },
  },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider === 'google' && profile?.email_verified === true
    },
    session({ session, user }) {
      return {
        expires: session.expires,
        user: { id: user.id, email: user.email, name: user.name, image: user.image },
      }
    },
  },
  events: {
    async signIn({ user }) {
      if (user.id && user.email) await syncAdmin(db, user.id, user.email)
    },
  },
})

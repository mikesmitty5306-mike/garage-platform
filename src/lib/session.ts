import { effectiveRoles } from './admin'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '../auth'
import { db } from './db'
import { origin } from './config'
export async function currentUser() {
  const session = await auth()
  const user = session?.user?.id
    ? await db.user.findUnique({ where: { id: session.user.id } })
    : null
  return user && { ...user, roles: effectiveRoles(user) }
}
export async function requireUser(path = '/dashboard') {
  const user = await currentUser()
  if (!user) redirect('/signin?next=' + encodeURIComponent(path))
  return user
}
export async function adminUser() {
  const user = await requireUser('/admin')
  if (!user.roles.includes('admin')) redirect('/dashboard')
  return user
}
export async function checkForm() {
  if ((await headers()).get('origin') !== origin()) throw new Error('Invalid form origin')
}

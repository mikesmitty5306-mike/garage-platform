import type { User } from '@prisma/client'
import type { Tx } from './db'

function listed(email: string) {
  return (process.env.ADMIN_EMAILS || '')
    .toLowerCase()
    .split(',')
    .some((s) => s.trim() === email.toLowerCase())
}
export function effectiveRoles(user: Pick<User, 'roles' | 'email'>) {
  return listed(user.email) ? user.roles : user.roles.filter((role) => role !== 'admin')
}
export async function syncAdmin(tx: Tx, id: string, email: string) {
  if (listed(email))
    await tx.user.updateMany({
      where: { id, NOT: { roles: { has: 'admin' } } },
      data: { roles: { push: 'admin' } },
    })
}

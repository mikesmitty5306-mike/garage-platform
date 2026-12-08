import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
const cache = globalThis as typeof globalThis & { platformDb?: PrismaClient }
export const db = (cache.platformDb ??= new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: process.env.PLATFORM_LOCAL === '1' ? 1 : 8,
  }),
}))
export type Tx = import('@prisma/client').Prisma.TransactionClient

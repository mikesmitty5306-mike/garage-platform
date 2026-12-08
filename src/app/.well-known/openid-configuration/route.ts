import { discovery } from '@/lib/oidc'
export const dynamic = 'force-dynamic'
export function GET() {
  return Response.json(discovery())
}

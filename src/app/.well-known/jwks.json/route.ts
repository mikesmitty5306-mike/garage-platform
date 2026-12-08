import { signingKeys } from '@/lib/oidc'
export const dynamic = 'force-dynamic'
export async function GET() {
  return Response.json(
    { keys: [(await signingKeys()).jwk] },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}

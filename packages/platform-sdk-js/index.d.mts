import type { JWTPayload } from 'jose'
export interface Options {
  issuer: string
  audience: string
}
export function verifyToken(token: string, options: Options): Promise<JWTPayload>
export function hasEntitlement(claims: JWTPayload, product: string): boolean
interface ExpressLikeRequest {
  headers: { authorization?: string }
}
interface ExpressLikeResponse {
  status(n: number): { end(): unknown }
}
export function requireEntitlement(
  product: string,
  options?: Options,
): {
  (req: Request): Promise<Response | undefined>
  (req: ExpressLikeRequest, res: ExpressLikeResponse, next: () => void): Promise<unknown>
}

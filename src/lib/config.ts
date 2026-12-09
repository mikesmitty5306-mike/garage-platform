export const mockMode = () =>
  process.env.PLATFORM_LOCAL === '1' && process.env.NODE_ENV !== 'production'
export function required(key: string) {
  const value = process.env[key]
  if (!value) throw new Error('Set ' + key + ' in the environment')
  return value
}
export function origin() {
  return new URL(required('APP_URL')).origin
}

export function coachConnectorMode() {
  return process.env.COACH_DB_API_URL?.trim() && process.env.COACH_DB_PROVISIONING_SECRET?.trim()
    ? 'invite-api'
    : 'managed-access'
}

export const secureCookies = () => process.env.NODE_ENV === 'production' || process.env.APP_URL?.startsWith('https:') === true

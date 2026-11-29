const DEFAULT_BASE_URL = 'http://127.0.0.1:3001'

export function resolveBaseUrl(): string {
  const fromEnv = import.meta.env.VITE_PLACES_BASE_URL
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) {
    return fromEnv.replace(/\/$/, '')
  }
  return DEFAULT_BASE_URL
}

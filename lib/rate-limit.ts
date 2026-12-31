const WINDOW_MS = 10 * 60 * 1000
const attempts = new Map<string, number[]>()

/** Best-effort, per-instance limiter: a basic brake for public endpoints, not strong protection. */
export function isRateLimited(key: string, max: number): boolean {
  const now = Date.now()
  if (attempts.size > 5000) attempts.clear()
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < WINDOW_MS)
  recent.push(now)
  attempts.set(key, recent)
  return recent.length > max
}

export const clientIp = (headers: Headers) => headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'

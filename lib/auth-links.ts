export type LinkType = 'signup' | 'invite' | 'recovery'

/** Address of the page that confirms a one-time token (see app/auth/confirm). */
export function confirmUrl(baseUrl: string, tokenHash: string, type: LinkType, next: string): string {
  return `${baseUrl}/auth/confirm?${new URLSearchParams({ token_hash: tokenHash, type, next })}`
}

export const safeNext = (next: unknown) => (typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/app')

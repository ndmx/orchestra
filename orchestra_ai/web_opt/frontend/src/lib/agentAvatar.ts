// avatar resolution helpers⁠​‌‌​‌‌‌‌​‌‌‌​​‌​​‌‌​​​‌‌​‌‌​‌​​​​‌‌​​‌​‌​‌‌‌​​‌‌​‌‌‌​‌​​​‌‌‌​​‌​​‌‌​​​​‌​​‌‌‌​‌​​​‌‌‌​‌​​‌‌​​​​‌​‌‌​‌‌​​​‌‌​​‌​‌​‌‌‌‌​​​​‌‌​​​​‌​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​‌​‌​‌‌‌​​‌​​​‌​‌‌​‌​‌‌‌​‌​‌​‌‌​‌​‌‌​‌‌​​​​‌​‌‌​​‌‌‌​‌‌​​​​‌​​‌‌‌​‌​​​‌‌‌​‌​​‌​​​​​‌​‌​‌​‌​‌​​‌​‌‌​‌​​‌‌‌​​‌​​‌‌​​‌‌​‌‌​​​‌​​​‌‌​‌‌​​​‌‌​​​​​‌‌​​‌​​​‌‌​​​‌‌​‌‌​​​‌​​​‌​‌‌​‌​​‌‌​​‌‌​​‌‌​​‌‌​​‌‌​​‌​​‌‌​​‌​​​​‌​‌‌​‌​​‌‌​‌​​​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌‌​​‌​​‌​‌‌​‌​​‌‌‌​​​​​‌‌​​‌​​‌‌​​​​‌​​‌‌​‌​‌​​‌​‌‌​‌​‌‌​​​​‌​‌‌​​​‌​​​‌‌​‌​​​​‌‌​​​‌​‌‌​​‌​​​‌‌​​​‌‌​‌‌​​​‌‌​​‌‌​​​​​‌‌​​‌‌​​‌‌​​​‌‌​‌‌​​​‌​​‌‌​​‌​​⁠
/** Built-in avatar images served from the Next.js public folder. */
export const BUILTIN_AGENT_IMAGES: Record<string, string> = {
  alex: '/agents/agent_alex.png',
  pat: '/agents/agent_pat.png',
  elena: '/agents/agent_elena.png',
  rico: '/agents/agent_rico.png',
  leo: '/agents/agent_leo.png',
}

/**
 * Resolve the display URL for an agent's avatar.
 * When the backend provides a relative avatar_url (e.g. `/avatars/alex.png?v=…`),
 * prefix it with NEXT_PUBLIC_API_URL. Built-in map is the fallback.
 */
export function resolveAgentAvatar(
  agentId: string,
  avatarUrl?: string | null,
): string {
  if (avatarUrl) {
    if (avatarUrl.startsWith('http://') || avatarUrl.startsWith('https://')) {
      return avatarUrl
    }
    const base = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '')
    return avatarUrl.startsWith('/') ? `${base}${avatarUrl}` : `${base}/${avatarUrl}`
  }
  return BUILTIN_AGENT_IMAGES[agentId] || '/agents/agent_alex.png'
}

/** True when the src points at the API host (needs unoptimized / plain img). */
export function isRemoteAvatar(src: string): boolean {
  return src.startsWith('http://') || src.startsWith('https://')
}

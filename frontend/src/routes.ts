/**
 * Rotas da plataforma. Toda página fica logo abaixo do BASE_URL (/gaydevs/platform);
 * qualquer outro caminho é "página não encontrada", nunca uma seção.
 * Para uma página nova: inclua em PlatformPage/matchPage e em frontend/public/.htaccess.
 */
export type PlatformPage =
  | { name: 'home' }
  | { name: 'apply' }
  | { name: 'onboarding' }
  /** `identifier` é o slug da enquete, 'new' para criar, ou null na lista. */
  | { name: 'polls'; identifier: string | null }
  | { name: 'applicants'; id: string | null }
  | { name: 'not-found' }

const platformBase = __PLATFORM_BASE__.replace(/\/+$/, '')

function matchPage(relative: string): PlatformPage {
  if (relative === '') return { name: 'home' }
  if (relative === 'apply') return { name: 'apply' }
  if (relative === 'onboarding') return { name: 'onboarding' }
  const polls = relative.match(/^polls(?:\/([^/]+))?$/)
  if (polls) return { name: 'polls', identifier: polls[1] ?? null }
  const applicants = relative.match(/^applicants(?:\/([^/]+))?$/)
  if (applicants) return { name: 'applicants', id: applicants[1] ?? null }
  return { name: 'not-found' }
}

/** Interpreta um pathname: base da plataforma, caminho relativo a ela e a página correspondente. */
export function platformRoute(pathname: string) {
  const inside = platformBase === '' || pathname === platformBase || pathname.startsWith(`${platformBase}/`)
  // Fora do BASE_URL (só acontece em testes) a raiz do site vale como base.
  const base = inside ? platformBase : ''
  const relative = pathname.slice(base.length).replace(/^\/+|\/+$/g, '')
  return { base, relative, page: matchPage(relative), path: (segment: string) => `${base}/${segment}` }
}

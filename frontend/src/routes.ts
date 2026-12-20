/**
 * Rotas da plataforma. Toda página fica logo abaixo do BASE_URL (/gaydevs/platform);
 * qualquer outro caminho é "página não encontrada", nunca uma seção.
 * Para uma página nova: inclua em PlatformPage/matchPage e em frontend/public/.htaccess.
 */
export type PlatformPage =
  | { name: 'home' }
  | { name: 'apply' }
  /** `identifier` é o slug da enquete, 'new' para criar, ou null na lista. */
  | { name: 'polls'; identifier: string | null }
  | { name: 'applicants'; id: string | null }
  | { name: 'members'; id: string | null }
  | { name: 'not-found' }

/** Tira as barras do fim (e do começo, com `start`) sem regex, que retrocederia em sequências longas de barras. */
function trimSlashes(value: string, { start = false } = {}) {
  let from = 0
  let to = value.length
  while (start && from < to && value[from] === '/') from++
  while (to > from && value[to - 1] === '/') to--
  return value.slice(from, to)
}

const platformBase = trimSlashes(__PLATFORM_BASE__)

function matchPage(relative: string): PlatformPage {
  if (relative === '') return { name: 'home' }
  if (relative === 'apply') return { name: 'apply' }
  const polls = relative.match(/^polls(?:\/([^/]+))?$/)
  if (polls) return { name: 'polls', identifier: polls[1] ?? null }
  const applicants = relative.match(/^applicants(?:\/([^/]+))?$/)
  if (applicants) return { name: 'applicants', id: applicants[1] ?? null }
  const members = relative.match(/^members(?:\/([^/]+))?$/)
  if (members) return { name: 'members', id: members[1] ?? null }
  return { name: 'not-found' }
}

/** Interpreta um pathname: base da plataforma, caminho relativo a ela e a página correspondente. */
export function platformRoute(pathname: string) {
  const inside = platformBase === '' || pathname === platformBase || pathname.startsWith(`${platformBase}/`)
  // Fora do BASE_URL (só acontece em testes) a raiz do site vale como base.
  const base = inside ? platformBase : ''
  const relative = trimSlashes(pathname.slice(base.length), { start: true })
  return { base, relative, page: matchPage(relative), path: (segment: string) => `${base}/${segment}` }
}

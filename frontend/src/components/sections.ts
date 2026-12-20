/**
 * Registro das seções da plataforma com marca própria (ícone + wordmark /gdevs/...).
 * Uma seção nova começa aqui; o passo a passo está em docs/frontend-sections.md.
 */
export const sections = {
  polls: { icon: 'polls-icon.svg', wordmark: '/gdevs/polls', label: 'abrir enquetes' },
  apply: { icon: 'apply-icon.svg', wordmark: '/gdevs/apply', label: 'abrir candidatura', modifier: 'section-brand--apply' },
  members: { icon: 'members-icon.svg', wordmark: '/gdevs/members', label: 'abrir membros', modifier: 'section-brand--members' },
  applicants: { icon: 'apply-icon.svg', wordmark: '/gdevs/applicants', label: 'abrir candidaturas', modifier: 'section-brand--apply' },
} as const

export type SectionKey = keyof typeof sections

/** Regra única da segunda linha do header: páginas internas sempre; a inicial só quando o hero sai da tela. */
export function sectionNavVisible({ atSectionHome, heroVisible }: { atSectionHome: boolean; heroVisible: boolean }): boolean {
  return !atSectionHome || !heroVisible
}

/**
 * Quem entra em cada área restrita. É o único lugar com essa regra: telas, menu e links entre áreas
 * perguntam aqui, então um papel novo (ou uma área aberta a mais de um papel) é uma linha neste mapa.
 * O servidor continua sendo quem de fato barra; isto só decide o que mostrar.
 */
export type RestrictedArea = 'applicants' | 'members'

const rolesByArea: Record<RestrictedArea, readonly string[]> = {
  applicants: ['admin'],
  members: ['admin'],
}

export const canAccessArea = (user: { member_type?: string } | null | undefined, area: RestrictedArea): boolean =>
  Boolean(user?.member_type) && rolesByArea[area].includes(user!.member_type!)

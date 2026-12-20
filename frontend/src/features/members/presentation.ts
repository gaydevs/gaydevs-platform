export const statusLabels = { active: 'ativo', inactive: 'inativo' } as const
/** Todo gdev admitido é membro; só o papel de admin merece destaque. */
export const adminBadge = (memberType: 'member' | 'admin') => (memberType === 'admin' ? 'admin' : null)

export const memberTabs = ['active', 'inactive'] as const
export const statusTabLabels = { active: 'ativos', inactive: 'inativos' } as const

/** A aba no endereço (?status=inactive); ativos é o padrão e mantém o endereço limpo. */
export function memberTabFromAddress(): 'active' | 'inactive' {
  const status = new URLSearchParams(window.location.search).get('status')
  return status === 'inactive' ? 'inactive' : 'active'
}

const monthYear = (value: string) => new Date(value).toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })
const fullDate = (value: string) => new Date(value).toLocaleDateString('pt-BR')

export interface ProfileTag { key: string; text: string; tone: 'neutral' | 'info' | 'negative'; applicantId?: string }

/** As tags da ficha, na ordem em que aparecem: papel, origem, desde quando, desativação e último acesso. */
export function profileTags(user: { member_type: 'member' | 'admin'; status: 'active' | 'inactive' }, profile: { applicant_id: string | null; member_since: string | null; deactivated_at: string | null; last_seen_at: string | null }, lastSeenText: (timestamp: string) => string): ProfileTag[] {
  const tags: ProfileTag[] = []
  if (user.member_type === 'admin') tags.push({ key: 'admin', text: 'admin', tone: 'info' })
  if (profile.applicant_id) tags.push({ key: 'applicant', text: 'veio de candidatura', tone: 'neutral', applicantId: profile.applicant_id })
  if (profile.member_since) tags.push({ key: 'since', text: `desde ${monthYear(profile.member_since)}`, tone: 'neutral' })
  if (user.status === 'inactive' && profile.deactivated_at) tags.push({ key: 'deactivated', text: `inativo desde ${fullDate(profile.deactivated_at)}`, tone: 'negative' })
  tags.push({ key: 'seen', text: profile.last_seen_at ? lastSeenText(profile.last_seen_at) : 'nunca acessou', tone: 'neutral' })
  return tags
}

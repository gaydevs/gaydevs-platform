import type { ChangeEntry } from '../../components/ChangeHistory'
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

/** Linha do card na lista: o papel (só admin) e o último acesso; a situação já é a aba aberta. */
export function cardMeta(member: { member_type: 'member' | 'admin'; last_seen_at?: string | null }, lastSeenText: (timestamp: string) => string): string {
  return [adminBadge(member.member_type), member.last_seen_at ? lastSeenText(member.last_seen_at) : 'nunca acessou'].filter(Boolean).join(' · ')
}

const monthYear = (value: string) => new Date(value).toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })
const fullDate = (value: string) => new Date(value).toLocaleDateString('pt-BR')

export interface ProfileTag { key: string; text: string; tone: 'neutral' | 'info' | 'negative' }

/** As tags da ficha, na ordem em que aparecem: papel, desde quando, desativação e último acesso. */
export function profileTags(user: { member_type: 'member' | 'admin'; status: 'active' | 'inactive' }, profile: { applicant_id: string | null; member_since: string | null; deactivated_at: string | null; last_seen_at: string | null }, lastSeenText: (timestamp: string) => string): ProfileTag[] {
  const tags: ProfileTag[] = []
  if (user.member_type === 'admin') tags.push({ key: 'admin', text: 'admin', tone: 'info' })
  if (profile.member_since) tags.push({ key: 'since', text: `desde ${monthYear(profile.member_since)}`, tone: 'neutral' })
  if (user.status === 'inactive' && profile.deactivated_at) tags.push({ key: 'deactivated', text: `inativo desde ${fullDate(profile.deactivated_at)}`, tone: 'negative' })
  tags.push({ key: 'seen', text: profile.last_seen_at ? lastSeenText(profile.last_seen_at) : 'nunca acessou', tone: 'neutral' })
  return tags
}

/** Cada alteração na linha do tempo: o selo é o campo mudado, e a cor acompanha o sentido (reativar verde, desativar vermelho). */
export function memberTimeline<T extends { id: string | number; field: string; label: string; new_value: unknown; description: string; actor_name: string | null; occurred_at: string; reason?: string | null }>(history: T[], profile: { applicant_id: string | null; member_since: string | null }): ChangeEntry[] {
  const changes: ChangeEntry[] = history.map(change => ({
    id: change.id, description: change.description, actor_name: change.actor_name, occurred_at: change.occurred_at, reason: change.reason,
    badge: change.label.toLowerCase(), kind: change.field === 'status' ? (change.new_value === 'inactive' ? 'rejected' : 'approved') : 'other',
  }))
  // A entrada como membro é a mais antiga: fecha a lista, quando a data é conhecida.
  if (!profile.member_since) return changes
  return [...changes, { id: 'joined', description: profile.applicant_id ? 'Entrou como membro, a partir de uma candidatura' : 'Entrou como membro', actor_name: null, occurred_at: profile.member_since, badge: 'entrada', kind: 'created' }]
}

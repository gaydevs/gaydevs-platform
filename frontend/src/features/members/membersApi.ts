import { request } from '../auth/api'

export type MemberStatus = 'active' | 'inactive'

export interface AdminMember { id: string; name: string; status: MemberStatus; member_type: 'member' | 'admin'; row_version: number
  /** Só vem na lista; null quando a pessoa nunca entrou. */
  last_seen_at?: string | null }

/** Um campo alterado numa operação; `description` é a mudança em linguagem legível. */
export interface MemberChange {
  id: number; operation_id: string; field: string; label: string; old_value: unknown; new_value: unknown
  description: string; reason: string | null; actor_name: string | null; occurred_at: string
}

/** O que as tags da ficha mostram; datas em ISO 8601, nulas quando não há registro. */
export interface MemberProfile { applicant_id: string | null; member_since: string | null; deactivated_at: string | null; last_seen_at: string | null }

export interface MemberDetail { user: AdminMember; profile: MemberProfile; history: MemberChange[]; changed?: boolean }

export const listMembers = (signal?: AbortSignal) => request<{ data: AdminMember[] }>('admin/users', { signal, cache: 'no-store' }).then(result => result.data)

export const getMember = (id: string, signal?: AbortSignal) => request<MemberDetail>(`admin/users/${encodeURIComponent(id)}`, { signal, cache: 'no-store' })

/** Uma chave por ação da pessoa: repetir a mesma confirmação (ex.: rede caiu) não duplica o registro. */
export function newEventKey(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  // Fora de contexto seguro (ex.: http na rede local) não há randomUUID, mas getRandomValues existe.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** A versão enviada é a que a tela mostra: se outra pessoa alterou antes, o servidor recusa (409). */
export const changeMemberStatus = (user: AdminMember, status: MemberStatus, eventKey: string, reason?: string) => request<MemberDetail>(`admin/users/${encodeURIComponent(user.id)}`, {
  method: 'PATCH',
  body: JSON.stringify({ changes: { status }, expected_version: user.row_version, event_key: eventKey, ...(reason?.trim() ? { reason: reason.trim() } : {}) }),
}, true)

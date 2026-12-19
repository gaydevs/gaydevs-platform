import { request } from '../auth/api'

export type UserStatus = 'active' | 'inactive'

export interface AdminUser { id: string; name: string; status: UserStatus; member_type: 'member' | 'admin'; row_version: number }

/** Um campo alterado numa operação; `description` é a mudança em linguagem legível. */
export interface UserChange {
  id: number; operation_id: string; field: string; label: string; old_value: unknown; new_value: unknown
  description: string; reason: string | null; actor_name: string | null; occurred_at: string
}

export interface UserDetail { user: AdminUser; history: UserChange[]; changed?: boolean }

export const listUsers = (signal?: AbortSignal) => request<{ data: AdminUser[] }>('admin/users', { signal, cache: 'no-store' }).then(result => result.data)

export const getUser = (id: string, signal?: AbortSignal) => request<UserDetail>(`admin/users/${encodeURIComponent(id)}`, { signal, cache: 'no-store' })

/** Uma chave por ação da pessoa: repetir a mesma confirmação (ex.: rede caiu) não duplica o registro. */
export function newEventKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

/** A versão enviada é a que a tela mostra: se outra pessoa alterou antes, o servidor recusa (409). */
export const changeUserStatus = (user: AdminUser, status: UserStatus, eventKey: string, reason?: string) => request<UserDetail>(`admin/users/${encodeURIComponent(user.id)}`, {
  method: 'PATCH',
  body: JSON.stringify({ changes: { status }, expected_version: user.row_version, event_key: eventKey, ...(reason?.trim() ? { reason: reason.trim() } : {}) }),
}, true)

import { elapsedPollTime } from './pollPresentation'
import { platformRoute } from '../routes'
import { ApiError } from './auth/api'
import type { Poll, PollAuditEvent, PollListResponse } from './pollsApi'

export function pollsBase(): string {
  return platformRoute(window.location.pathname).path('polls')
}

export function pollElapsedTime(poll: Pick<Poll, 'created_at'>): string {
  return elapsedPollTime(poll.created_at ?? null, null, 'iniciada')
}

export function pollClosedElapsedTime(poll: Pick<Poll, 'closed_at'>): string {
  return elapsedPollTime(poll.closed_at, null, 'encerrada')
}

export function translatePollCreateApiMessage(message: string, field: string): string {
  if (/[áéíóúãõç]/i.test(message) || /^(a|o|as|os|informe|adicione|escolha|não|nao)\b/i.test(message.trim())) return message
  const normalized = message.toLowerCase()
  const optionMatch = field.match(/^options?[.]([0-9]+)$/)
  const fieldLabel = optionMatch ? `A opção ${Number(optionMatch[1]) + 1}` : field === 'question' ? 'A pergunta' : 'Este campo'
  if (normalized.includes('duplicate value')) return `${fieldLabel} está repetida.`
  if (normalized.includes('required')) return `${fieldLabel} é obrigatória.`
  if (normalized.includes('at least') && normalized.includes('character')) return `${fieldLabel} precisa ter pelo menos 10 caracteres.`
  if (normalized.includes('at least') && normalized.includes('item')) return 'A enquete precisa ter mais de uma opção.'
  if (normalized.includes('format') || normalized.includes('regex')) return 'A pergunta precisa ter pelo menos 2 palavras.'
  if (normalized.includes('string')) return `${fieldLabel} precisa ser um texto.`
  if (normalized.includes('array')) return 'As opções precisam ser informadas em uma lista.'
  if (normalized.includes('maximum') || normalized.includes('max')) return `${fieldLabel} excedeu o limite de caracteres.`
  return optionMatch || field === 'question' ? `Não foi possível validar ${field === 'question' ? 'a pergunta' : 'esta opção'}.` : 'Não foi possível validar os dados da enquete.'
}

export function pollCreateApiFieldErrors(reason: unknown): { fields: Set<string>; messages: Record<string, string>; generalMessage?: string } | null {
  if (!(reason instanceof ApiError)) return null
  const fields = new Set<string>()
  const messages: Record<string, string> = {}
  let generalMessage: string | undefined
  for (const [key, values] of Object.entries(reason.errors ?? {})) {
    const message = values[0]
    if (!message) continue
    if (key === 'question') {
      fields.add('question')
      messages.question = translatePollCreateApiMessage(message, key)
      continue
    }
    const optionMatch = key.match(/^options?[.]([0-9]+)$/)
    if (optionMatch) {
      const field = `option-${optionMatch[1]}`
      fields.add(field)
      messages[field] = translatePollCreateApiMessage(message, key)
      continue
    }
    generalMessage = translatePollCreateApiMessage(message, key)
  }
  return fields.size > 0 || generalMessage ? { fields, messages, generalMessage } : null
}

export const POLL_REFRESH_INTERVAL_MS = 15_000
export const POLL_PAGE_SIZE = 3
export const LOGIN_PROMPT_SHAKE_MS = 420

export function normalizePollList(value: PollListResponse | Poll[]): PollListResponse {
  if (Array.isArray(value)) return { polls: value, next_cursor: null, has_more: false, synced_at: new Date().toISOString() }
  return value
}

export function comparePolls(left: Poll, right: Poll): number {
  if (left.closed !== right.closed) return left.closed ? 1 : -1
  const leftCreatedAt = left.created_at ? Date.parse(left.created_at) : Number.NaN
  const rightCreatedAt = right.created_at ? Date.parse(right.created_at) : Number.NaN
  if (Number.isFinite(leftCreatedAt) && Number.isFinite(rightCreatedAt) && leftCreatedAt !== rightCreatedAt) return rightCreatedAt - leftCreatedAt
  return right.id.localeCompare(left.id)
}

export function mergePolls(current: Poll[], incoming: Poll[]): Poll[] {
  const merged = new Map(current.map((poll) => [poll.id, poll]))
  incoming.forEach((poll) => merged.set(poll.id, poll))
  return [...merged.values()].sort(comparePolls)
}

export interface VoteMutation { optionId: string; changedOptionIds: string[] }

export function togglePollSelection(selection: string[], optionId: string, allowMultiple: boolean): string[] {
  return allowMultiple
    ? (selection.includes(optionId) ? selection.filter((value) => value !== optionId) : [...selection, optionId])
    : (selection.includes(optionId) ? [] : [optionId])
}

export function changedOptionIds(previous: string[], next: string[]): string[] {
  return [...new Set([...previous, ...next])].filter((optionId) => previous.includes(optionId) !== next.includes(optionId))
}

export function selectionDiff(previous: string[], next: string[]): { addedOptions: string[]; removedOptions: string[] } {
  return {
    addedOptions: next.filter((optionId) => !previous.includes(optionId)),
    removedOptions: previous.filter((optionId) => !next.includes(optionId)),
  }
}

export function formatAuditDate(value: string | null): string {
  if (!value) return 'sem data'
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}

export function auditCancellationReason(reason: string | null): string {
  return ({
    replaced: 'substituído por outro voto',
    withdrawn: 'voto retirado',
    option_removed: 'opção removida',
    option_hidden: 'opção ocultada',
  } as Record<string, string>)[reason ?? ''] ?? 'voto cancelado'
}

export function auditEventTitle(event: PollAuditEvent): string {
  if (event.type === 'poll_created') return 'Enquete adicionada'
  if (event.type === 'option_added') return `Opção adicionada: ${event.option_label ?? 'Opção removida'}`
  if (event.type === 'option_hidden') return `Opção ocultada: ${event.option_label ?? 'Opção removida'}`
  if (event.type === 'vote_recorded') return `Voto registrado: ${event.option_label ?? 'Opção removida'}`
  if (event.type === 'vote_canceled') return `Voto cancelado: ${event.option_label ?? 'Opção removida'}`
  return 'Enquete encerrada'
}

export function auditEventActor(event: PollAuditEvent): string | null {
  if (event.actor) return `por ${event.actor.name}`
  if (event.type === 'vote_recorded' || event.type === 'vote_canceled') return 'voto sem identificação'
  return null
}

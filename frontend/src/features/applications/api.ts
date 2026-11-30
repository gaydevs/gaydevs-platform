import { request, ApiError } from '../auth/api'
import type { OtpRequest } from '../auth/api'

export type Step = 'identification' | 'whatsapp' | 'profiles' | 'origin' | 'collaboration' | 'terms' | 'ready'
export type Status = 'draft' | 'pending' | 'approved' | 'rejected'
export interface Fields {
  email: string; first_name: string | null; last_name: string | null; whatsapp: string | null
  linkedin: string | null; github: string | null; instagram: string | null; referral_source: string | null
  collaboration_interest: boolean | null; collaboration_community?: boolean | null; collaboration_platform?: boolean | null; collaboration_other?: string | null
  github_skip_confirmed: boolean
}
export interface Consent {
  consent_key: string; version: string; accepted_at: string; document_version?: string | null
  document_opened?: boolean | null; document_max_scroll_percent?: number | null
  /** Admin detail only: the text the candidate agreed to. */
  text?: string | null
}
export type EntryConsents = { personal_data: string; community: string }
export interface Proposal { version: string; paragraphs: string[] }
export interface Terms { version: string; proposal: Proposal; privacy_notice: string; privacy_sections?: {id:string; title:string; text:string}[]; consents: {key: string; version: string; text: string}[] }
export interface Config { enabled: boolean; sitekey?: string; action?: string; cooldown?: number }
export interface Session { status: Status; current_step?: Step | 'submitted'; revision?: number; fields?: Fields; whatsapp_url?: string; consents?: Consent[]; terms_version?: string; profile_checks?: Record<string, 'valid' | 'invalid' | 'inconclusive'> }
export interface Summary { id: string; first_name: string; last_name: string; submitted_at: string; status: Status; referral_source?: string | null; collaboration_interest?: boolean }
export interface Detail extends Summary { revision: number; fields: Fields; consents: Consent[]; admin_notes: string | null; whatsapp_url: string | null; reviewed_at: string | null; reviewed_by: string | null; reviewed_by_name?: string | null; notification_status: string | null }
export interface Page { data: Summary[]; current_page: number; last_page: number; total?: number }
const change = <T>(path: string, body: object, method = 'POST') => request<T>(path, {method, body: JSON.stringify(body)}, true)
export const getConfig = () => request<Config>('applications/config')
export const getTerms = () => request<Terms>('applications/terms')
export async function getCandidate(): Promise<Session | null> {
  try { return await request<Session>('applications/session') }
  catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e }
}
export const issueCode = (email: string, token: string, consents: EntryConsents) => change<OtpRequest>('applications/otp', {email, turnstile_token: token, consents})
// The server stores the acceptances and document signals as soon as the e-mail is sent.
export const startApplication = (email: string, consents: EntryConsents, openedDocuments: Partial<EntryConsents>, scrolledDocuments: Partial<Record<keyof EntryConsents, number>>) => change<void>('applications/start', {
  email, consents, opened_documents: openedDocuments, scrolled_documents: scrolledDocuments,
})
export const verifyCode = (id: string, code: string, consents: EntryConsents, openedDocuments: Partial<EntryConsents>, scrolledDocuments: Partial<Record<keyof EntryConsents, number>>) => change<{status: Status | 'member'}>('applications/verify', {
  otp_request_id: id, code, consents, opened_documents: openedDocuments, scrolled_documents: scrolledDocuments,
})
export const saveStep = (step: Step, data: object) => change<Session>('applications/steps/' + step, data, 'PATCH')
export const submitApplication = (revision: number) => change<Session>('applications/submit', {revision})
export const exitCandidate = () => change<void>('applications/logout', {})
export const listApplications = (page: number) => request<Page>('applications?page=' + page)
export const getApplication = (id: string) => request<Detail>('applications/' + encodeURIComponent(id))
export const saveNotes = (id: string, revision: number, admin_notes: string) => change<Detail>('applications/' + encodeURIComponent(id) + '/notes', {revision, admin_notes}, 'PATCH')
export const decideApplication = (id: string, decision: 'approve' | 'reject') => change<{status: Status}>('applications/' + encodeURIComponent(id) + '/' + decision, {})
export const markOnboardingSeen = () => change<void>('me/onboarding/seen', {})

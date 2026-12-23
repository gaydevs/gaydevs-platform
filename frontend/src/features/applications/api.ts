import { request, ApiError } from '../auth/api'
import type { OtpRequest } from '../auth/api'

export type Step = 'identification' | 'birth_date' | 'whatsapp' | 'profiles' | 'origin' | 'collaboration' | 'terms' | 'ready'
export type Status = 'draft' | 'pending' | 'approved' | 'rejected'
/** Statuses only the admin sees (tab "outros"): the e-mail was never confirmed. */
export type OtherStatus = 'unverified' | 'abandoned' | 'rate_limited'
export interface Fields {
  email: string; first_name: string | null; last_name: string | null; whatsapp: string | null
  /** YYYY-MM-DD. */
  birth_date?: string | null
  linkedin: string | null; github: string | null; instagram: string | null; referral_source: string | null
  collaboration_interest: boolean | null; collaboration_community?: boolean | null; collaboration_platform?: boolean | null; collaboration_other?: string | null
  github_skip_confirmed: boolean
}
export interface Consent {
  consent_key: string; version: string; accepted_at: string; document_version?: string | null
  document_opened?: boolean | null; document_max_scroll_percent?: number | null
  /** Admin detail only: the check the candidate marked (label) and the full statement (text), of the version accepted. */
  label?: string | null; text?: string | null
}
export type EntryConsents = { personal_data: string; community: string }
export interface Proposal { version: string; paragraphs: string[] }
export interface RulesDocument extends Proposal { title: string }
export interface Terms { version: string; proposal: Proposal; rules?: RulesDocument; progressive?: RulesDocument; privacy_notice: string; privacy_sections?: {id:string; title:string; text:string}[]; consents: TermsConsent[] }
/** A statement the candidate checks: label = what the check shows (same label = one check), text = full statement, link_text = end of the label that opens the document. */
export interface TermsConsent { key: string; version: string; text: string; label?: string; link_text?: string | null; document?: string | null; step?: 'entry' | 'terms' }
export interface Config { enabled: boolean; sitekey?: string; action?: string; cooldown?: number }
/** minor: under 18 today, by the server's clock; the application stays at the birth date step. */
export interface Session { id?: string; status: Status; current_step?: Step | 'submitted'; revision?: number; fields?: Fields; whatsapp_url?: string; consents?: Consent[]; terms_version?: string; minor?: boolean }
/** Admin tabs: draft is "em andamento" (e-mail confirmed, still filling in the form); others holds every other status. */
/** `minors`: drafts stopped at the birth date for being under 18, kept out of `draft` ("em andamento"). */
export type AdminTab = 'pending' | 'draft' | 'minors' | 'approved' | 'rejected' | 'others'
export interface Summary {
  id: string; first_name: string | null; last_name: string | null; status: Status | OtherStatus; submitted_at: string | null; created_at?: string | null
  email?: string; current_step?: Step | 'submitted' | 'email' | null; email_verified_at?: string | null; updated_at?: string | null
  reviewed_at?: string | null; reviewed_by_name?: string | null; referral_source?: string | null; collaboration_interest?: boolean
  /** List only: under 18 today (the date itself is on the detail). */
  minor?: boolean
}
export interface Detail extends Summary { revision: number; fields: Fields; consents: Consent[]; admin_notes: string | null; whatsapp_url: string | null; reviewed_at: string | null; reviewed_by: string | null; reviewed_by_name?: string | null; member_id?: string | null; notification_status: string | null; events?: ApplicationEvent[] }
/** Lifecycle event of an application (created, email_verified, submitted, notes_updated, approved, rejected, abandoned, rate_limited...). */
export interface ApplicationEvent { type: string; step: string | null; occurred_at: string; actor_name: string | null }
export interface Page { data: Summary[]; current_page: number; last_page: number; total?: number; status?: AdminTab; counts?: Record<AdminTab, number> }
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
export const verifyCode = (id: string, code: string, consents: EntryConsents, openedDocuments: Partial<EntryConsents>, scrolledDocuments: Partial<Record<keyof EntryConsents, number>>) => change<{status: Status | 'member' | 'inactive_member'; whatsapp_url?: string}>('applications/verify', {
  otp_request_id: id, code, consents, opened_documents: openedDocuments, scrolled_documents: scrolledDocuments,
})
// The session cookie is shared by every tab: each change names the application the tab shows, and the server refuses
// it (409) when another tab has since signed in with another e-mail.
export const saveStep = (applicationId: string, step: Step, data: object) => change<Session>('applications/steps/' + step, {application_id: applicationId, ...data}, 'PATCH')
export const submitApplication = (applicationId: string, revision: number) => change<Session>('applications/submit', {application_id: applicationId, revision})
export const exitCandidate = () => change<void>('applications/logout', {})
export const listApplications = (status: AdminTab, page: number, perPage?: number) => request<Page>(`applications?status=${status}&page=${page}${perPage ? `&per_page=${perPage}` : ''}`)
export const getApplication = (id: string) => request<Detail>('applications/' + encodeURIComponent(id))
export const saveNotes = (id: string, revision: number, admin_notes: string) => change<Detail>('applications/' + encodeURIComponent(id) + '/notes', {revision, admin_notes}, 'PATCH')
export type Decision = 'approve' | 'reject'
export const decideApplication = (id: string, decision: Decision) => change<{status: Status}>('applications/' + encodeURIComponent(id) + '/' + decision, {})

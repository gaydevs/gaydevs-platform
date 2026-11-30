import { useState, type ReactNode, type Ref } from 'react'
import { ActionLink } from '../../components/ActionLink'
import { followInternalLink } from '../../components/internalLink'
import { SectionHero } from '../../components/SectionHero'
import { SectionDetailSkeleton, SectionListSkeleton, Shine, SkeletonText } from '../../components/SectionSkeletons'
import { elapsedPollTime } from '../pollPresentation'
import { ApplicationReviewCard } from './ApplicationReviewCard'
import type { Consent, Detail, Status, Summary } from './api'
import { adminReviewItems } from './presentation'

const statusLabels: Partial<Record<Status, string>> = { pending: 'pendente', approved: 'aprovada', rejected: 'recusada' }
/** What happened to the admin e-mail for this application, in the admin's words. */
const notificationLabels: Record<string, string> = {
  pending: 'entra no próximo e-mail diário aos admins',
  sending: 'saindo no e-mail diário aos admins',
  sent: 'avisada no e-mail diário aos admins',
  unknown: 'não dá para saber se o e-mail aos admins saiu',
  failed: 'o e-mail aos admins não saiu',
}

const fullName = (first: string | null | undefined, last: string | null | undefined) => [first, last].filter(Boolean).join(' ') || '—'
const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function StatusEyebrow({ status }: { status: Status }) {
  return <span className={`poll-card__status application-status application-status--${status}`}>{statusLabels[status] ?? status}</span>
}

/** "5 candidaturas aguardam avaliação" under the hero. */
export function QueueCount({ total }: { total: number }) {
  return <p className="section-lead">{total === 0 ? 'Nenhuma candidatura aguardando avaliação.' : total === 1 ? '1 candidatura aguarda avaliação.' : `${total} candidaturas aguardam avaliação.`}</p>
}

/** Queue card, built like the poll card: status, name, how long it waits and what helps triage. */
export function ApplicationCard({ item, path, onNavigate }: { item: Summary; path: string; onNavigate: (path: string) => void }) {
  const meta = [item.referral_source && `conheceu por ${item.referral_source}`, item.collaboration_interest && 'quer colaborar'].filter(Boolean).join(' · ')
  return <a className="poll-card application-card" href={path} onClick={(event) => followInternalLink(event, path, onNavigate)}>
    <StatusEyebrow status={item.status} />
    <h2>{fullName(item.first_name, item.last_name)}</h2>
    <span className="poll-card__dates">{elapsedPollTime(item.submitted_at, null, 'enviada')}</span>
    {meta && <p>{meta}</p>}
  </a>
}

function documentSignal(consent: Consent): string | null {
  if (consent.document_opened === false) return 'não abriu o documento'
  if (consent.document_opened !== true) return null
  const percent = consent.document_max_scroll_percent
  return percent === null || percent === undefined ? 'abriu o documento' : `abriu o documento e leu até ${percent}%`
}

type RecordEntry = { at: string; kind: 'consent' | 'submit' | 'approved' | 'rejected'; badge: string; lines: { text: string; note?: string | null }[] }

/** Acceptances given at the same moment (one click) become one entry. */
function consentEntries(consents: Consent[]): RecordEntry[] {
  const groups = new Map<string, RecordEntry>()
  for (const consent of consents) {
    const entry = groups.get(consent.accepted_at) ?? { at: consent.accepted_at, kind: 'consent', badge: 'aceite', lines: [] }
    entry.lines.push({ text: consent.text ?? consent.consent_key, note: documentSignal(consent) })
    groups.set(consent.accepted_at, entry)
  }
  return [...groups.values()].map(entry => ({ ...entry, badge: entry.lines.length > 1 ? 'aceites' : 'aceite' }))
}

/** Git-log timeline (same as the landing): acceptances, submission and decision, oldest first. */
function ApplicationRecord({ detail }: { detail: Detail }) {
  const decided = detail.reviewed_at && (detail.status === 'approved' || detail.status === 'rejected')
  const entries: RecordEntry[] = [
    ...consentEntries(detail.consents),
    { at: detail.submitted_at, kind: 'submit' as const, badge: 'envio', lines: [{ text: 'candidatura enviada', note: detail.notification_status ? notificationLabels[detail.notification_status] ?? detail.notification_status : null }] },
    ...(decided ? [{ at: detail.reviewed_at!, kind: detail.status as 'approved' | 'rejected', badge: statusLabels[detail.status] ?? detail.status, lines: [{ text: `${detail.status === 'approved' ? 'aprovada' : 'recusada'} por ${detail.reviewed_by_name ?? 'um admin'}` }] }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at))
  return <section className="application-record" aria-labelledby="application-record-title">
    <h2 id="application-record-title">registro</h2>
    <ol className="timeline">{entries.map((entry, index) => <li className={`timeline-entry commit-${entry.kind}`} key={`${entry.at}-${index}`}>
      <div className="commit-meta"><time dateTime={entry.at}>{dateTime(entry.at)}</time><span className="commit-badge">{entry.badge}</span></div>
      {entry.lines.length === 1
        ? <><h3>{entry.lines[0].text}</h3>{entry.lines[0].note && <p>{entry.lines[0].note}</p>}</>
        : <ul className="application-record__lines">{entry.lines.map(line => <li key={line.text}><h3>{line.text}</h3>{line.note && <p>{line.note}</p>}</li>)}</ul>}
    </li>)}</ol>
  </section>
}

interface DecisionProps {
  detail: Detail
  busy: boolean
  onSaveNotes: (notes: string) => Promise<boolean>
  onDecide: (decision: 'approve' | 'reject') => Promise<void>
}

/** Side panel: talk to the candidate, keep internal notes and decide (with an explicit confirmation). */
function DecisionPanel({ detail, busy, onSaveNotes, onDecide }: DecisionProps) {
  const [notes, setNotes] = useState(detail.admin_notes ?? '')
  const [saved, setSaved] = useState(false)
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null)
  const pending = detail.status === 'pending'
  const firstName = detail.fields.first_name || 'esta pessoa'
  const unchanged = notes === (detail.admin_notes ?? '')
  return <aside className="application-decision" aria-label="decisão">
    {detail.whatsapp_url && <ActionLink link={{ label: 'conversar no WhatsApp', href: detail.whatsapp_url }} secondary />}
    {pending
      ? <>
        <label className="application-decision__notes">
          <span>observações internas</span>
          <textarea className="application-textarea" placeholder="só admins veem" maxLength={10000} disabled={busy} value={notes} onChange={(event) => { setNotes(event.target.value); setSaved(false) }} />
        </label>
        <button className="action-link action-link--secondary" type="button" disabled={busy || unchanged} onClick={() => void onSaveNotes(notes).then(setSaved)}>{saved && unchanged ? 'observações salvas' : 'salvar observações'}</button>
        {!decision
          ? <div className="application-decision__verdict">
            <button className="action-link" type="button" disabled={busy} onClick={() => setDecision('approve')}>aprovar</button>
            <button className="action-link action-link--secondary" type="button" disabled={busy} onClick={() => setDecision('reject')}>recusar</button>
          </div>
          : <div className="application-decision__confirm" role="group" aria-label="confirmar decisão">
            <p>{decision === 'approve' ? `Aprovar ${firstName}? A pessoa vira membro ativo da plataforma.` : `Recusar a candidatura de ${firstName}?`}</p>
            <div className="application-decision__verdict">
              <button className="action-link" type="button" disabled={busy} onClick={() => void onDecide(decision).then(() => setDecision(null))}>{decision === 'approve' ? 'sim, aprovar' : 'sim, recusar'}</button>
              <button className="action-link action-link--secondary" type="button" disabled={busy} onClick={() => setDecision(null)}>cancelar</button>
            </div>
          </div>}
      </>
      : <>
        <p className={`application-decision__result application-status--${detail.status}`}>{detail.status === 'approved' ? 'aprovada' : 'recusada'}{detail.reviewed_by_name && ` por ${detail.reviewed_by_name}`}{detail.reviewed_at && ` em ${dateTime(detail.reviewed_at)}`}</p>
        {detail.admin_notes && <div className="application-decision__notes"><span>observações internas</span><p>{detail.admin_notes}</p></div>}
      </>}
  </aside>
}

/** One application: status, name and waiting time; the candidate's form next to the decision panel; the record below. */
export function ApplicationDetail({ detail, busy, error, onSaveNotes, onDecide }: DecisionProps & { error: ReactNode }) {
  return <section className="section-page container application-admin-detail" aria-labelledby="application-title">
    <div className="section-heading">
      <StatusEyebrow status={detail.status} />
      <h1 id="application-title">{fullName(detail.fields.first_name, detail.fields.last_name)}</h1>
      <p className="poll-date-meta">{elapsedPollTime(detail.submitted_at, null, 'enviada')}</p>
    </div>
    {error}
    {/* Mobile: form, decision, record. Desktop: form and record on the left, decision sticky on the right. */}
    <div className="application-admin-layout">
      <ApplicationReviewCard label="ficha do candidato" listLabel="dados do candidato" items={adminReviewItems(detail.fields, detail.whatsapp_url)} />
      {/* Restarts only when the application or its status changes; saving notes keeps the "salvas" feedback. */}
      <DecisionPanel key={`${detail.id}:${detail.status}`} detail={detail} busy={busy} onSaveNotes={onSaveNotes} onDecide={onDecide} />
      <ApplicationRecord detail={detail} />
    </div>
  </section>
}

/** Queue skeleton: the section hero, the count line and list cards. */
export function AdminLoading() {
  return <SectionListSkeleton section="applicants" label="Carregando candidaturas…" lead />
}

/** Skeleton of one application: the detail's own tags and classes, with text swapped for shines (pending case). */
export function AdminDetailLoading() {
  const valueWidths = ['11em', '15em', '8em']
  return <SectionDetailSkeleton label="Carregando candidatura…" className="application-admin-detail">
    <div className="section-heading" aria-hidden="true">
      <span className="poll-card__status"><SkeletonText width="6em" /></span>
      <h1><SkeletonText width="7ch" /></h1>
      <p className="poll-date-meta"><SkeletonText width="14em" /></p>
    </div>
    <div className="application-admin-layout" aria-hidden="true">
      <section className="application-review">
          <dl className="application-review__list">{['e-mail', 'whatsapp', 'linkedin', 'github', 'instagram', 'origem', 'colaborar'].map((key, index) => <div className="application-review__row" key={key}>
            <dt><SkeletonText width="8em" /></dt>
            <dd><SkeletonText width={valueWidths[index % valueWidths.length]} /></dd>
          </div>)}</dl>
      </section>
      <aside className="application-decision">
        <Shine className="skeleton__button" />
        <div className="application-decision__notes"><span><SkeletonText width="10em" /></span><Shine className="skeleton__textarea skeleton__textarea--notes" /></div>
        <Shine className="skeleton__button" />
        <div className="application-decision__verdict"><Shine className="skeleton__button" /><Shine className="skeleton__button" /></div>
      </aside>
    </div>
  </SectionDetailSkeleton>
}

export function QueueHero({ iconRef }: { iconRef?: Ref<HTMLImageElement> }) {
  return <SectionHero section="applicants" titleId="admin-applications-title" iconRef={iconRef} />
}

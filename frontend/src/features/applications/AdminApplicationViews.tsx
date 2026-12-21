import { useState, type ReactNode, type Ref } from 'react'
import { ActionLink } from '../../components/ActionLink'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { FilterTabs } from '../../components/FilterTabs'
import { dateTime } from '../../components/formatDateTime'
import { CrossAreaLink } from '../../components/CrossAreaLink'
import { ListCard } from '../../components/ListCard'
import { LoadingSpinner } from '../../components/LoadingSpinner'
import { SectionHero } from '../../components/SectionHero'
import { StatusLabel, type StatusTone } from '../../components/StatusLabel'
import { Tag, TagList } from '../../components/Tag'
import { Timeline, TimelineSkeleton } from '../../components/Timeline'
import { SectionDetailSkeleton, SectionListSkeleton, Shine, SkeletonText } from '../../components/SectionSkeletons'
import { messageForApiError, type AuthenticatedUser } from '../auth/api'
import { elapsedPollTime } from '../pollPresentation'
import { ApplicationReviewCard } from './ApplicationReviewCard'
import type { AdminTab, ApplicationEvent, Consent, Decision, Detail, OtherStatus, Status, Summary } from './api'
import { ADULT_AGE, CHILD_AGE, adminReviewItems, adminTabs, ageOn, isConflict } from './presentation'

type AnyStatus = Status | OtherStatus
const statusLabels: Record<AnyStatus, string> = {
  pending: 'pendente', draft: 'em andamento', approved: 'aprovada', rejected: 'recusada',
  unverified: 'e-mail não confirmado', abandoned: 'recomeçada', rate_limited: 'bloqueada por limite',
}
/** Tab "outros": what each remaining status means, shown on the card and in the panel. */
const otherStatusInfo: Record<OtherStatus, string> = {
  unverified: 'pediu o código e não confirmou o e-mail',
  abandoned: 'recomeçou com o mesmo e-mail antes de confirmar o código',
  rate_limited: 'atingiu o limite de pedidos de código',
}
const isOtherStatus = (status: AnyStatus): status is OtherStatus => status in otherStatusInfo
const tabLabels: Record<AdminTab, string> = { pending: 'pendentes', draft: 'em andamento', minors: 'menores de 18', approved: 'aprovadas', rejected: 'recusadas', others: 'outros' }
const emptyMessages: Record<AdminTab, string> = {
  pending: 'Nenhuma candidatura aguardando avaliação.',
  draft: 'Ninguém está preenchendo uma candidatura agora.',
  minors: 'Nenhuma candidatura parada por idade agora.',
  approved: 'Nenhuma candidatura aprovada ainda.',
  rejected: 'Nenhuma candidatura recusada.',
  others: 'Nenhuma candidatura em outra situação.',
}
/** Where a draft stopped, in the words of the form. */
const stepLabels: Record<string, string> = {
  email: 'confirmação do e-mail', identification: 'nome', birth_date: 'data de nascimento', whatsapp: 'whatsapp', profiles: 'perfis', origin: 'como conheceu',
  collaboration: 'colaboração', terms: 'confirmações finais', ready: 'revisão final', submitted: 'envio',
}
/** What happened to the admin e-mail for this application, in the admin's words. */
const notificationLabels: Record<string, string> = {
  pending: 'entra no próximo e-mail diário aos admins',
  sending: 'saindo no e-mail diário aos admins',
  sent: 'avisada no e-mail diário aos admins',
  unknown: 'não dá para saber se o e-mail aos admins saiu',
  failed: 'o e-mail aos admins não saiu',
}

const fullName = (first: string | null | undefined, last: string | null | undefined) => [first, last].filter(Boolean).join(' ')
const elapsed = (at: string | null | undefined, verb: string) => elapsedPollTime(at ?? null, null, verb)

/** The time line of a card or page heading: what happened last, and when. */
function timeLine(item: Pick<Summary, 'status' | 'submitted_at' | 'reviewed_at' | 'reviewed_by_name' | 'updated_at' | 'email_verified_at' | 'created_at'>): string {
  if (isOtherStatus(item.status)) return elapsed(item.created_at, 'criada')
  if (item.status === 'draft') return elapsed(item.updated_at ?? item.email_verified_at, 'atualizada')
  if (item.status === 'approved' || item.status === 'rejected') return elapsed(item.reviewed_at, statusLabels[item.status] ?? item.status) + (item.reviewed_by_name ? ` por ${item.reviewed_by_name}` : '')
  return elapsed(item.submitted_at, 'enviada')
}

/** Color of each status: waiting = info, in progress = attention, decided = positive/negative, never sent = neutral. */
const statusTones: Record<AnyStatus, StatusTone> = {
  pending: 'info', draft: 'warning', approved: 'positive', rejected: 'negative', unverified: 'neutral', abandoned: 'neutral', rate_limited: 'negative',
}

export function StatusEyebrow({ status }: { status: AnyStatus }) {
  return <StatusLabel tone={statusTones[status] ?? 'neutral'}>{statusLabels[status] ?? status}</StatusLabel>
}

/** Tabs with at least one application (the current one always shows), each with how many it holds. */
export function ApplicationTabs({ current, counts, onSelect }: { current: AdminTab; counts?: Partial<Record<AdminTab, number>>; onSelect: (tab: AdminTab) => void }) {
  return <FilterTabs label="candidaturas por situação" panelId="applications-panel" current={current} onSelect={onSelect}
    tabs={adminTabs.map(tab => ({ key: tab, label: tabLabels[tab], count: counts?.[tab] ?? 0 }))} />
}

export function EmptyTab({ tab }: { tab: AdminTab }) {
  return <p className="poll-empty">{emptyMessages[tab]}</p>
}

/** List card, built like the poll card: status, name, the latest event and what helps triage. */
export function ApplicationCard({ item, path, onNavigate }: { item: Summary; path: string; onNavigate: (path: string) => void }) {
  const meta = isOtherStatus(item.status) ? otherStatusInfo[item.status] : item.status === 'draft'
    ? [`parou em ${stepLabels[item.current_step ?? ''] ?? item.current_step ?? '—'}`, item.minor && 'menor de 18'].filter(Boolean).join(' · ')
    : [item.referral_source && `conheceu por ${item.referral_source}`, item.collaboration_interest && 'quer colaborar'].filter(Boolean).join(' · ')
  // A draft may not have a name yet: the confirmed e-mail identifies it.
  return <ListCard path={path} onNavigate={onNavigate} status={<StatusEyebrow status={item.status} />}
    title={fullName(item.first_name, item.last_name) || item.email || '—'} time={timeLine(item)} meta={meta || undefined} />
}

function documentSignal(consent: Consent): string | null {
  if (consent.document_opened === false) return 'não abriu o documento'
  if (consent.document_opened !== true) return null
  const percent = consent.document_max_scroll_percent
  return percent === null || percent === undefined ? 'abriu o documento' : `abriu o documento e leu até ${percent}%`
}

type RecordKind = 'created' | 'verify' | 'consent' | 'submit' | 'notes' | 'approved' | 'rejected' | 'other'
type RecordEntry = { at: string; kind: RecordKind; badge: string; lines: { text: string; note?: string | null }[] }

/**
 * Acceptances given at the same moment (one click) become one entry. Opening a document again updates the
 * same acceptance; a second row of the same acceptance only exists when the document changed version.
 */
function consentEntries(consents: Consent[]): RecordEntry[] {
  const groups = new Map<string, RecordEntry>()
  const seen = new Set<string>()
  for (const consent of [...consents].sort((a, b) => Date.parse(a.accepted_at) - Date.parse(b.accepted_at))) {
    const entry = groups.get(consent.accepted_at) ?? { at: consent.accepted_at, kind: 'consent', badge: 'aceite', lines: [] }
    const again = seen.has(consent.consent_key) ? 'aceitou de novo a nova versão do documento' : null
    seen.add(consent.consent_key)
    // The check the person marked; statements sharing one check (SFW and NSFW) show once.
    const text = consent.label || consent.text || consent.consent_key
    if (!entry.lines.some(line => line.text === text)) entry.lines.push({ text, note: [again, documentSignal(consent)].filter(Boolean).join('; ') || null })
    groups.set(consent.accepted_at, entry)
  }
  return [...groups.values()].map(entry => ({ ...entry, badge: entry.lines.length > 1 ? 'aceites' : 'aceite' }))
}

/** One lifecycle event as a record entry, in the admin's words. */
function eventEntry(event: ApplicationEvent, detail: Detail): RecordEntry {
  const by = event.actor_name ? ` por ${event.actor_name}` : ''
  const entry = (kind: RecordKind, badge: string, text: string, note?: string | null): RecordEntry => ({ at: event.occurred_at, kind, badge, lines: [{ text, note }] })
  switch (event.type) {
    case 'created': return entry('created', 'início', 'informou o e-mail e pediu o código de confirmação')
    case 'email_verified': return entry('verify', 'e-mail', 'e-mail confirmado com o código')
    case 'submitted': return entry('submit', 'envio', 'candidatura enviada', detail.notification_status ? notificationLabels[detail.notification_status] ?? detail.notification_status : null)
    case 'notes_updated': return entry('notes', 'notas', `observações internas atualizadas${by}`)
    case 'approved': return entry('approved', 'aprovada', `aprovada${by}`)
    case 'rejected': return entry('rejected', 'recusada', `recusada${by}`)
    case 'abandoned': return entry('other', 'recomeço', 'recomeçou com o mesmo e-mail antes de confirmar o código')
    case 'rate_limited': return entry('other', 'limite', 'pedido de código recusado pelo limite de tentativas')
    case 'reapplication': return entry('other', 'nova candidatura', 'começou uma nova candidatura depois da recusa')
    case 'minor_blocked': return entry('other', 'menor de 18', 'informou data de nascimento de menor de 18 e parou nessa etapa')
    default: return entry('other', event.type, event.type)
  }
}

/**
 * Git-log timeline (same as the landing), by date: the lifecycle events and the acceptances. Dates without an
 * event (older data) still show, and the creation is always there, so the record is never empty.
 */
function ApplicationRecord({ detail }: { detail: Detail }) {
  const events = detail.events ?? []
  const has = (type: string) => events.some(event => event.type === type)
  const fallback = (type: string, at: string | null | undefined, actor: string | null = null): ApplicationEvent[] => at && !has(type) ? [{ type, step: null, occurred_at: at, actor_name: actor }] : []
  const decision = detail.status === 'approved' || detail.status === 'rejected' ? fallback(detail.status, detail.reviewed_at, detail.reviewed_by_name ?? null) : []
  const entries: RecordEntry[] = [
    ...[...fallback('created', detail.created_at), ...fallback('email_verified', detail.email_verified_at), ...events, ...fallback('submitted', detail.submitted_at), ...decision].map(event => eventEntry(event, detail)),
    ...consentEntries(detail.consents),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return <section className="application-record" aria-labelledby="application-record-title">
    <h2 id="application-record-title">registro</h2>
    {entries.length === 0
      ? <p className="poll-empty">Nada registrado para esta candidatura.</p>
      : <Timeline items={entries.map((entry, index) => ({ id: `${entry.at}-${index}`, at: entry.at, kind: entry.kind, badge: entry.badge, lines: entry.lines.map(line => ({ text: line.text, notes: [line.note] })) }))} />}
  </section>
}

interface DecisionProps {
  detail: Detail
  busy: boolean
  /** Saves the notes against the revision the edit started from (another admin's change in between is a conflict). */
  onSaveNotes: (notes: string, revision: number) => Promise<void>
  onDecide: (decision: Decision) => Promise<void>
  /** A failure outside the confirmation dialog, shown above the form. */
  onError: (reason: unknown) => void
}

/**
 * Notes being typed: kept until saved, against the revision the typing started from.
 * `conflict`: saving them was refused because another admin changed the application in between.
 */
type NotesDraft = { text: string; revision: number; conflict?: boolean } | null

/**
 * What the textarea shows and whether it differs from what is saved. After a conflict, once the application is
 * reloaded, the other admin's notes (`theirs`) show next to the draft, which then saves on the new revision.
 * A refresh without a conflict never moves the draft: saving it is refused and shows the conflict first.
 */
function notesState(detail: Detail, draft: NotesDraft) {
  const saved = detail.admin_notes ?? ''
  const notes = draft?.text ?? saved
  const changed = notes !== saved
  const typedOn = changed && draft ? draft.revision : detail.revision
  const rebased = changed && draft?.conflict === true && draft.revision < detail.revision
  return { notes, changed, typedOn, revision: rebased ? detail.revision : typedOn, theirs: rebased ? saved : null }
}

const decisionCopy: Record<Decision, { eyebrow: string; title: string; effect: string; confirm: string; tone: 'danger' | 'positive' }> = {
  approve: { eyebrow: 'APROVAR', title: 'Aprovar esta candidatura?', effect: 'A pessoa vira membro ativo da plataforma.', confirm: 'aprovar', tone: 'positive' },
  reject: { eyebrow: 'RECUSAR', title: 'Recusar esta candidatura?', effect: 'A candidatura fica como recusada. A pessoa pode enviar uma nova depois.', confirm: 'recusar', tone: 'danger' },
}

interface PanelProps extends Pick<DecisionProps, 'detail' | 'busy'> {
  /** Who is looking and how to navigate, for the link to the member this application became. */
  viewer?: AuthenticatedUser | null
  onNavigate?: (path: string) => void
  draft: NotesDraft
  onDraft: (draft: NotesDraft) => void
  onAsk: (decision: Decision) => void
  /** Saves the notes typed (or, after a conflict, opens the choice between the two texts). */
  onSave: () => Promise<void>
}

/**
 * Side panel: talk to the candidate, keep internal notes and ask for a decision.
 * While nobody types, the notes follow the live refresh.
 */
function DecisionPanel({ detail, busy, draft, onDraft, onAsk, onSave, viewer, onNavigate }: PanelProps) {
  const [saving, setSaving] = useState(false)
  const { notes, changed, typedOn } = notesState(detail, draft)
  const whatsapp = detail.whatsapp_url && <ActionLink link={{ label: 'conversar no WhatsApp', href: detail.whatsapp_url }} secondary />
  const age = ageOn(detail.fields.birth_date)
  // Minors cannot send the application, so these notes only show while it is in progress.
  const ageNotes = age !== null && age < ADULT_AGE && <>
    <p className="application-decision__info">Menor de 18 anos: a candidatura fica parada na data de nascimento até a pessoa completar 18. Converse pelo WhatsApp.</p>
    {age < CHILD_AGE && <p className="application-decision__info">Menor de 12 anos: pela LGPD, dado de criança só pode ser mantido com consentimento de um dos pais. Converse com a pessoa e anonimize a candidatura pelo procedimento de atendimento aos titulares.</p>}
  </>
  if (detail.status === 'draft') return <aside className="application-decision" aria-label="decisão">
    {whatsapp}
    {ageNotes}
    <p className="application-decision__info">Ainda preenchendo: parou em {stepLabels[detail.current_step ?? ''] ?? detail.current_step ?? '—'}. Aprovar e recusar ficam disponíveis depois do envio.</p>
  </aside>
  if (isOtherStatus(detail.status)) return <aside className="application-decision" aria-label="decisão">
    <p className="application-decision__info">A pessoa {otherStatusInfo[detail.status]}. Não dá para aprovar nem recusar: a candidatura nunca foi enviada.</p>
  </aside>
  if (detail.status !== 'pending') return <aside className="application-decision" aria-label="decisão">
    {detail.member_id && <CrossAreaLink viewer={viewer} area="members" id={detail.member_id} onNavigate={onNavigate}>ver membro</CrossAreaLink>}
    {whatsapp}
    <p className={`application-decision__result status-label--${statusTones[detail.status]}`}>{statusLabels[detail.status]}{detail.reviewed_by_name && ` por ${detail.reviewed_by_name}`}{detail.reviewed_at && ` em ${dateTime(detail.reviewed_at)}`}</p>
    {detail.admin_notes && <div className="application-decision__notes"><span>observações internas</span><p>{detail.admin_notes}</p></div>}
  </aside>
  const save = () => {
    setSaving(true)
    void onSave().finally(() => setSaving(false))
  }
  return <aside className="application-decision" aria-label="decisão">
    {whatsapp}
    <label className="application-decision__notes">
      <span>observações internas</span>
      <textarea className="application-textarea" placeholder="só admins veem" maxLength={10000} disabled={busy} value={notes} onChange={(event) => onDraft({ text: event.target.value, revision: typedOn, conflict: draft?.conflict })} />
    </label>
    {/* Muted until the notes change; while saving the label blurs under a spinner, as in the other forms. */}
    <button className={`action-link application-decision__save${changed || saving ? '' : ' action-link--secondary'}`} type="button" disabled={busy || saving || !changed} aria-busy={saving || undefined} onClick={save}>
      <span>salvar observações</span>{saving && <LoadingSpinner />}
    </button>
    <div className="application-decision__verdict">
      <button className="action-link" type="button" disabled={busy} onClick={() => onAsk('approve')}>aprovar</button>
      <button className="action-link action-link--secondary" type="button" disabled={busy} onClick={() => onAsk('reject')}>recusar</button>
    </div>
  </aside>
}

/** One application: status, name and latest event; the candidate's form next to the decision panel; the record below. */
export function ApplicationDetail({ detail, busy, error, onSaveNotes, onDecide, onError, viewer, onNavigate }: DecisionProps & { error: ReactNode; viewer?: AuthenticatedUser | null; onNavigate?: (path: string) => void }) {
  const [draft, setDraft] = useState<NotesDraft>(null)
  const [asking, setAsking] = useState<Decision | null>(null)
  // Our own confirmation keeps the dialog while it closes, after the status has already changed.
  const [confirming, setConfirming] = useState(false)
  // Notes in conflict: the choice between the two texts, and the decision asked for meanwhile, which comes after it.
  const [comparing, setComparing] = useState(false)
  const [decisionAfter, setDecisionAfter] = useState<Decision | null>(null)
  const name = fullName(detail.fields.first_name, detail.fields.last_name) || detail.fields.email || '—'
  const { notes, changed, revision, theirs } = notesState(detail, draft)
  const copy = asking && decisionCopy[asking]
  // A refused save (another admin saved first): the application reloads and the choice opens over it.
  const conflictFound = () => { if (draft) setDraft({ ...draft, conflict: true }); setComparing(true) }
  const saveNotes = async () => {
    if (theirs !== null) { setComparing(true); return }
    try { await onSaveNotes(notes, revision); setDraft(null) } catch (reason) {
      if (isConflict(reason)) conflictFound()
      else onError(reason)
    }
  }
  // One dialog at a time: notes in conflict are chosen first, then the decision is asked.
  const ask = (decision: Decision) => {
    if (theirs === null) { setAsking(decision); return }
    setDecisionAfter(decision); setComparing(true)
  }
  const afterChoice = () => {
    setComparing(false)
    if (decisionAfter) { setAsking(decisionAfter); setDecisionAfter(null) }
  }
  const keepMine = async () => {
    await onSaveNotes(notes, revision).catch((reason: unknown) => {
      // Someone else saved again: the dialog stays, showing their newest notes.
      if (isConflict(reason)) conflictFound()
      throw reason
    })
    setDraft(null); afterChoice()
  }
  const keepSaved = () => { setDraft(null); afterChoice() }
  const lastNotes = detail.events?.filter(event => event.type === 'notes_updated').reduce<ApplicationEvent | null>((last, event) => !last || event.occurred_at > last.occurred_at ? event : last, null)
  const savedBy = lastNotes ? `${lastNotes.actor_name ? ` por ${lastNotes.actor_name}` : ''} em ${dateTime(lastNotes.occurred_at)}` : ''
  // Changed notes go first, so nothing typed is lost; once saved, trying again only decides.
  // If the notes are refused for a conflict, nothing is decided: the choice between the texts takes this dialog's place.
  const confirm = async (decision: Decision) => {
    setConfirming(true)
    if (changed) {
      try { await onSaveNotes(notes, revision); setDraft(null) } catch (reason) {
        setConfirming(false)
        if (!isConflict(reason)) throw reason
        conflictFound(); setDecisionAfter(decision)
        return
      }
    }
    try { await onDecide(decision) } catch (reason) {
      setConfirming(false)
      throw reason
    }
  }
  // If another admin decides first, the question no longer makes sense and the dialog goes away.
  const dialogOpen = detail.status === 'pending' || confirming
  return <section className="section-page container application-admin-detail" aria-labelledby="application-title">
    <div className="section-heading">
      <StatusEyebrow status={detail.status} />
      <h1 id="application-title">{name}</h1>
      <TagList label="informações da candidatura">
        <Tag>{detail.status === 'draft' ? elapsed(detail.email_verified_at, 'começou') : timeLine(detail)}</Tag>
        {detail.status === 'draft' && <Tag>parou em {stepLabels[detail.current_step ?? ''] ?? detail.current_step ?? '—'}</Tag>}
      </TagList>
    </div>
    {error}
    {/* Mobile: form, decision, record. Desktop: form and record on the left, decision sticky on the right. */}
    <div className="application-admin-layout">
      <ApplicationReviewCard label="ficha do candidato" listLabel="dados do candidato" items={adminReviewItems(detail.fields, detail.whatsapp_url)} />
      {/* Restarts only when the application or its status changes; saving notes keeps the "salvas" feedback. */}
      <DecisionPanel key={`${detail.id}:${detail.status}`} detail={detail} busy={busy} draft={draft} onDraft={setDraft} onAsk={ask} onSave={saveNotes} viewer={viewer} onNavigate={onNavigate} />
      <ApplicationRecord detail={detail} />
    </div>
    {asking && copy && dialogOpen && <ConfirmDialog section="applicants" wordmark={`/gdevs/applicants/${asking}`} eyebrow={copy.eyebrow} title={copy.title} subject={name}
      confirmLabel={copy.confirm} tone={copy.tone} onConfirm={() => confirm(asking)} errorMessage={messageForApiError} onClose={() => { setAsking(null); setConfirming(false) }}>
      <p>{copy.effect}</p>
      {changed && (notes.trim()
        ? <div className="confirm-dialog__note"><p>As observações foram alteradas e serão salvas junto:</p><blockquote>{notes}</blockquote></div>
        : <p className="confirm-dialog__note">As observações foram apagadas, e isso será salvo junto.</p>)}
    </ConfirmDialog>}
    {/* Closing (× or Esc) chooses nothing: the text stays typed, and saving or deciding asks again. */}
    {comparing && theirs !== null && !asking && <ConfirmDialog section="applicants" wordmark="/gdevs/applicants/notes" eyebrow="OBSERVAÇÕES" title="Qual texto fica?" subject={name}
      confirmLabel="manter o meu texto" cancelLabel="manter o texto salvo" tone="positive" onConfirm={keepMine} onCancel={keepSaved}
      errorMessage={reason => isConflict(reason) ? '' : messageForApiError(reason)} onClose={() => { setComparing(false); setDecisionAfter(null) }}>
      <p>Enquanto você editava, outras observações foram salvas.</p>
      <div className="confirm-dialog__note confirm-dialog__note--saved"><p>salvas agora{savedBy}:</p><blockquote>{theirs || '(vazias)'}</blockquote></div>
      <div className="confirm-dialog__note"><p>seu texto:</p><blockquote>{notes || '(vazio)'}</blockquote></div>
    </ConfirmDialog>}
  </section>
}

/** Placeholder pills with the size of the real tabs. */
function TabsSkeleton() {
  // The minors tab is rare, so the loading tabs leave it out.
  return <div className="filter-tabs" aria-hidden="true">{adminTabs.filter(tab => tab !== 'minors').map(tab =><Shine className={`skeleton__tab skeleton__tab--${tab}`} key={tab} />)}</div>
}

/** List skeleton: the section hero, the tabs and list cards. */
export function AdminLoading() {
  return <SectionListSkeleton section="applicants" label="Carregando candidaturas…" beforeList={<TabsSkeleton />} />
}

/** Skeleton of one application: the detail's own tags and classes, with text swapped for shines (pending case). */
export function AdminDetailLoading() {
  const valueWidths = ['11em', '15em', '8em']
  return <SectionDetailSkeleton label="Carregando candidatura…" className="application-admin-detail">
    <div className="section-heading" aria-hidden="true">
      <span className="status-label"><SkeletonText width="6em" /></span>
      <h1><SkeletonText width="7ch" /></h1>
      <div className="tag-list"><span className="tag"><SkeletonText width="9em" /></span></div>
    </div>
    <div className="application-admin-layout" aria-hidden="true">
      <section className="application-review">
        <dl className="application-review__list">{['e-mail', 'nascimento', 'whatsapp', 'linkedin', 'github', 'instagram', 'origem', 'colaborar'].map((key, index) => <div className="application-review__row" key={key}>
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
      <section className="application-record">
        <h2><SkeletonText width="6em" /></h2>
        <TimelineSkeleton />
      </section>
    </div>
  </SectionDetailSkeleton>
}

export function ListHero({ iconRef }: { iconRef?: Ref<HTMLImageElement> }) {
  return <SectionHero section="applicants" titleId="admin-applications-title" iconRef={iconRef} />
}

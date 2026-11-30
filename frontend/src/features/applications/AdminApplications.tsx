import { useEffect, useRef, useState } from 'react'
import { ActionLink } from '../../components/ActionLink'
import { SectionHero } from '../../components/SectionHero'
import { SectionDetailSkeleton, SectionListSkeleton, Shine, SkeletonText } from '../../components/SectionSkeletons'
import { useSectionBrandVisibility } from '../../components/useSectionBrandVisibility'
import { SectionAuthGate } from '../../components/SectionAuthGate'
import { messageForApiError, type AuthenticatedUser } from '../auth/api'
import * as api from './api'
import type { Detail, Page } from './api'

const labels: Record<string, string> = {
  email: 'E-mail', first_name: 'Nome', last_name: 'Sobrenome', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', github: 'GitHub',
  instagram: 'Instagram', referral_source: 'Origem', collaboration_interest: 'Interesse em colaboração',
  collaboration_community: 'Colaborar na organização da comunidade', collaboration_platform: 'Colaborar no desenvolvimento da plataforma',
  collaboration_other: 'Outras formas de ajudar', github_skip_confirmed: 'Confirmou ausência de GitHub',
}
const statusLabels: Record<string, string> = { pending: 'pendente', approved: 'aprovada', rejected: 'recusada' }

/** Queue skeleton: the section hero and list cards, like the polls landing. */
function AdminLoading() {
  return <SectionListSkeleton section="applicants" label="Carregando candidaturas…" meta={false} />
}

/** Skeleton of one application: the detail's own tags and classes, with text swapped for shines (pending case, with actions). */
function AdminDetailLoading() {
  const valueWidths = ['14em', '8em', '20em']
  return <SectionDetailSkeleton label="Carregando candidatura…" className="application-admin-detail">
    <div className="section-heading" aria-hidden="true">
      <p className="poll-card__status"><SkeletonText width="6em" /></p>
      <h1><SkeletonText width="7ch" /></h1>
      <p><SkeletonText width="24em" /></p>
    </div>
    <dl className="application-data" aria-hidden="true">{Object.keys(labels).map((key, index) => <div key={key}>
      <dt><SkeletonText width="9em" /></dt>
      <dd><SkeletonText width={valueWidths[index % valueWidths.length]} /></dd>
    </div>)}</dl>
    <Shine className="skeleton__button" />
    <h2 aria-hidden="true"><SkeletonText width="4ch" /></h2>
    <ul aria-hidden="true"><li><SkeletonText width="70%" /></li></ul>
    <div className="application-field" aria-hidden="true"><span><SkeletonText width="10em" /></span><Shine className="skeleton__textarea" /></div>
    <Shine className="skeleton__button" />
    <div className="application-actions" aria-hidden="true"><Shine className="skeleton__button skeleton__button--inline" /><Shine className="skeleton__button skeleton__button--inline" /></div>
  </SectionDetailSkeleton>
}

export function AdminApplications({ id, user, restoring, base, onNavigate, onLogin, onBrandVisibilityChange }: { id?: string; user: AuthenticatedUser | null; restoring: boolean; base: string; onNavigate: (p: string) => void; onLogin: () => void; onBrandVisibilityChange?: (visible: boolean) => void }) {
  const [page, setPage] = useState(1)
  const [list, setList] = useState<Page | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [notes, setNotes] = useState('')
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const allowed = user?.member_type === 'admin'
  const heroIcon = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!allowed) return
    let active = true
    const task = id
      ? api.getApplication(id).then(d => { if (active) { setDetail(d); setNotes(d.admin_notes ?? '') } })
      : api.listApplications(page).then(d => { if (active) setList(d) })
    task.catch(e => { if (active) setError(messageForApiError(e)) })
    return () => { active = false }
  }, [id, page, allowed, reload])
  const run = async (task: () => Promise<void>) => { setBusy(true); setError(''); try { await task() } catch (e) { setError(messageForApiError(e)) } finally { setBusy(false) } }
  const current = detail?.id === id ? detail : null
  const listReady = Boolean(list && list.current_page === page)
  // On the queue, the second header line appears once the hero scrolls away (same rule as the polls).
  useSectionBrandVisibility({ brandRef: heroIcon, enabled: !id && !restoring && Boolean(user) && (!allowed || listReady), onVisibilityChange: onBrandVisibilityChange })
  const errorNotice = error && <><p role="alert" className="poll-error">{error}</p><button className="application-text-button" onClick={() => { setError(''); setReload(v => v + 1) }}>tentar novamente</button></>

  // Without a session the login dialog opens over the skeleton, like the polls.
  const skeleton = id ? <AdminDetailLoading /> : <AdminLoading />
  return <SectionAuthGate mode="required" authenticated={Boolean(user)} restoring={restoring} fallback={skeleton} onRequireLogin={onLogin}>
    {restoring ? skeleton : !allowed
      // Signed in without permission: only say so (admins only).
      ? id
        ? <section className="section-page container"><p className="poll-empty">você não tem permissão para acessar esta área.</p></section>
        : <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title"><SectionHero section="applicants" titleId="admin-applications-title" iconRef={heroIcon} /><p className="poll-empty">você não tem permissão para acessar esta área.</p></section>
      : id
        ? !current
          ? error ? <section className="section-page container">{errorNotice}</section> : <AdminDetailLoading />
          : <section className="section-page container application-admin-detail" aria-labelledby="application-title">
            <div className="section-heading">
              <p className="poll-card__status">{statusLabels[current.status] ?? current.status}</p>
              <h1 id="application-title">{[current.fields.first_name, current.fields.last_name].filter(Boolean).join(' ') || '—'}</h1>
              <p>Submetida em {new Date(current.submitted_at).toLocaleString('pt-BR')} · Notificação: {current.notification_status ?? '—'}</p>
              {current.reviewed_at && <p>Decisão: {new Date(current.reviewed_at).toLocaleString('pt-BR')} · {current.reviewed_by}</p>}
            </div>
            {errorNotice}
            <dl className="application-data">{Object.entries(current.fields).map(([k, v]) => <div key={k}>
              <dt>{labels[k] ?? k}</dt>
              <dd>{typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : v ?? '—'}{typeof v === 'string' && ['linkedin', 'github', 'instagram'].includes(k) && v.startsWith('https://') && <> · <a href={v} target="_blank" rel="noopener noreferrer">abrir perfil</a></>}</dd>
            </div>)}</dl>
            {current.whatsapp_url && <ActionLink link={{ label: 'abrir WhatsApp', href: current.whatsapp_url }} secondary />}
            <h2>aceites</h2>
            <ul>{current.consents.map(c => <li key={c.consent_key + c.version}>
              {c.consent_key} · {c.version} · {new Date(c.accepted_at).toLocaleString('pt-BR')}
              {c.document_version && <> · documento {c.document_version}</>}
              {c.document_opened === true ? ' · modal aberto' : c.document_opened === false ? ' · sem abertura do modal' : null}
              {c.document_max_scroll_percent !== null && c.document_max_scroll_percent !== undefined && <> · rolagem máxima {c.document_max_scroll_percent}%</>}
            </li>)}</ul>
            <label className="application-field">Observações internas<textarea maxLength={10000} disabled={busy || current.status !== 'pending'} value={notes} onChange={e => setNotes(e.target.value)} /></label>
            {current.status === 'pending' && <>
              <button className="action-link action-link--secondary" disabled={busy} onClick={() => void run(async () => setDetail(await api.saveNotes(id, current.revision, notes)))}>salvar observações</button>
              {!decision
                ? <div className="application-actions"><button className="action-link" disabled={busy} onClick={() => setDecision('approve')}>aprovar</button><button className="action-link action-link--secondary" disabled={busy} onClick={() => setDecision('reject')}>recusar</button></div>
                : <div role="group" aria-label="confirmar decisão">
                  <p>Confirma {decision === 'approve' ? 'aprovar e criar o membro ativo' : 'recusar a candidatura'}?</p>
                  <div className="application-actions">
                    <button className="action-link" disabled={busy} onClick={() => void run(async () => { await api.decideApplication(id, decision); setDecision(null); setDetail(await api.getApplication(id)) })}>confirmar decisão</button>
                    <button className="action-link action-link--secondary" disabled={busy} onClick={() => setDecision(null)}>cancelar</button>
                  </div>
                </div>}
            </>}
          </section>
        : !list || !listReady
          ? error ? <section className="section-page section-page--landing container"><SectionHero section="applicants" />{errorNotice}</section> : <AdminLoading />
          : <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title">
            <SectionHero section="applicants" titleId="admin-applications-title" iconRef={heroIcon} />
            {errorNotice}
            {list.data.length === 0
              ? <p className="poll-empty">Nenhuma candidatura pendente.</p>
              : <div className="poll-list">{list.data.map(a => <button key={a.id} className="poll-card application-list-item" onClick={() => onNavigate(base + '/' + a.id)}>
                <span className="poll-card__status">{statusLabels[a.status] ?? a.status}</span>
                <strong>{a.first_name} {a.last_name}</strong>
                <p>{new Date(a.submitted_at).toLocaleString('pt-BR')}</p>
              </button>)}</div>}
            {list.last_page > 1 && <div className="application-actions">
              <button className="action-link action-link--secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>anterior</button>
              <span>Página {page} de {list.last_page}</span>
              <button className="action-link action-link--secondary" disabled={page >= list.last_page} onClick={() => setPage(p => p + 1)}>próxima</button>
            </div>}
          </section>}
  </SectionAuthGate>
}

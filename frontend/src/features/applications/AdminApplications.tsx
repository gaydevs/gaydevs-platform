import { useEffect, useRef, useState } from 'react'
import { SectionAuthGate } from '../../components/SectionAuthGate'
import { useSectionBrandVisibility } from '../../components/useSectionBrandVisibility'
import { messageForApiError, type AuthenticatedUser } from '../auth/api'
import * as api from './api'
import type { Detail, Page } from './api'
import { AdminDetailLoading, AdminLoading, ApplicationCard, ApplicationDetail, QueueCount, QueueHero } from './AdminApplicationViews'

/** Admin area (/applicants): the queue of pending applications and the review of one application. */
export function AdminApplications({ id, user, restoring, base, onNavigate, onLogin, onBrandVisibilityChange }: { id?: string; user: AuthenticatedUser | null; restoring: boolean; base: string; onNavigate: (p: string) => void; onLogin: () => void; onBrandVisibilityChange?: (visible: boolean) => void }) {
  const [page, setPage] = useState(1)
  const [list, setList] = useState<Page | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const allowed = user?.member_type === 'admin'
  const heroIcon = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!allowed) return
    let active = true
    const task = id
      ? api.getApplication(id).then(d => { if (active) setDetail(d) })
      : api.listApplications(page).then(d => { if (active) setList(d) })
    task.catch(e => { if (active) setError(messageForApiError(e)) })
    return () => { active = false }
  }, [id, page, allowed, reload])
  /** Runs an action with the panel disabled; returns whether it worked (errors show above the form). */
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await task(); return true } catch (e) { setError(messageForApiError(e)); return false } finally { setBusy(false) }
  }
  const current = detail?.id === id ? detail : null
  const listReady = Boolean(list && list.current_page === page)
  // On the queue, the second header line appears once the hero scrolls away (same rule as the polls).
  useSectionBrandVisibility({ brandRef: heroIcon, enabled: !id && !restoring && Boolean(user) && (!allowed || listReady), onVisibilityChange: onBrandVisibilityChange })
  const errorNotice = error && <div className="application-admin-error"><p role="alert" className="poll-error">{error}</p><button className="application-text-button" onClick={() => { setError(''); setReload(v => v + 1) }}>tentar novamente</button></div>

  // Without a session the login dialog opens over the skeleton, like the polls.
  const skeleton = id ? <AdminDetailLoading /> : <AdminLoading />
  let content
  if (restoring) content = skeleton
  else if (!allowed) {
    // Signed in without permission: only say so (admins only).
    content = id
      ? <section className="section-page container"><p className="poll-empty">você não tem permissão para acessar esta área.</p></section>
      : <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title"><QueueHero iconRef={heroIcon} /><p className="poll-empty">você não tem permissão para acessar esta área.</p></section>
  } else if (id) {
    content = current
      ? <ApplicationDetail detail={current} busy={busy} error={errorNotice}
        onSaveNotes={notes => run(async () => setDetail(await api.saveNotes(id, current.revision, notes)))}
        onDecide={async decision => { await run(async () => { await api.decideApplication(id, decision); setDetail(await api.getApplication(id)) }) }} />
      : error ? <section className="section-page container">{errorNotice}</section> : <AdminDetailLoading />
  } else if (!list || !listReady) {
    content = error ? <section className="section-page section-page--landing container"><QueueHero />{errorNotice}</section> : <AdminLoading />
  } else {
    content = <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title">
      <QueueHero iconRef={heroIcon} />
      <QueueCount total={list.total ?? list.data.length} />
      {errorNotice}
      {list.data.length > 0 && <div className="poll-list">{list.data.map(a => <ApplicationCard key={a.id} item={a} path={`${base}/${a.id}`} onNavigate={onNavigate} />)}</div>}
      {list.last_page > 1 && <div className="application-actions application-pagination">
        <button className="action-link action-link--secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>anterior</button>
        <span>página {page} de {list.last_page}</span>
        <button className="action-link action-link--secondary" disabled={page >= list.last_page} onClick={() => setPage(p => p + 1)}>próxima</button>
      </div>}
    </section>
  }
  return <SectionAuthGate mode="required" authenticated={Boolean(user)} restoring={restoring} fallback={skeleton} onRequireLogin={onLogin}>{content}</SectionAuthGate>
}

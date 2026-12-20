import { useCallback, useRef, useState } from 'react'
import { followInternalLink } from '../../components/internalLink'
import { SectionAuthGate } from '../../components/SectionAuthGate'
import { SkeletonCards } from '../../components/SectionSkeletons'
import { useSectionBrandVisibility } from '../../components/useSectionBrandVisibility'
import { messageForApiError, type AuthenticatedUser } from '../auth/api'
import { canAccessArea } from '../auth/areaAccess'
import * as api from './api'
import type { AdminTab } from './api'
import { adminTabs, isConflict } from './presentation'
import { AdminDetailLoading, AdminLoading, ApplicationCard, ApplicationDetail, ApplicationTabs, EmptyTab, ListHero } from './AdminApplicationViews'
import { useApplicationDetail, useApplicationList } from './useAdminApplications'

/** The tab in the address (?status=draft); pending is the default and keeps the address clean. */
function tabFromAddress(): AdminTab {
  const status = new URLSearchParams(window.location.search).get('status')
  return adminTabs.includes(status as AdminTab) ? status as AdminTab : 'pending'
}

/** Unknown or malformed id: same shape as the platform 404, with the way back to the list instead of a retry. */
function ApplicationNotFound({ list, onNavigate }: { list: string; onNavigate: (p: string) => void }) {
  return <section className="section-page container" aria-labelledby="application-not-found-title">
    <div className="section-heading">
      <p className="section-eyebrow">404</p>
      <h1 id="application-not-found-title">candidatura não encontrada</h1>
    </div>
    <a className="action-link" href={list} onClick={event => followInternalLink(event, list, onNavigate)}>voltar para a lista</a>
  </section>
}

/** Admin area (/applicants): applications by situation (tabs, lazy loaded) and the review of one application, both kept up to date. */
export function AdminApplications({ id, user, restoring, base, onNavigate, onLogin, onBrandVisibilityChange }: { id?: string; user: AuthenticatedUser | null; restoring: boolean; base: string; onNavigate: (p: string) => void; onLogin: () => void; onBrandVisibilityChange?: (visible: boolean) => void }) {
  const [tab, setTab] = useState<AdminTab>(tabFromAddress)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const allowed = canAccessArea(user, 'applicants')
  const heroIcon = useRef<HTMLImageElement>(null)
  const selectTab = useCallback((next: AdminTab) => {
    setTab(next); setActionError('')
    window.history.replaceState(null, '', next === 'pending' ? base : `${base}?status=${next}`)
  }, [base])
  const { sentinel, ...list } = useApplicationList({ enabled: allowed && !id, tab, onEmptyTab: selectTab })
  const application = useApplicationDetail({ enabled: allowed && Boolean(id), id, paused: busy })
  const current = application.detail
  /** Runs an action with the panel disabled; a failure reaches whoever asked, to show it where the person is. */
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setActionError('')
    try { await task() } finally { setBusy(false) }
  }
  // On the list, the second header line appears once the hero scrolls away (same rule as the polls).
  useSectionBrandVisibility({ brandRef: heroIcon, enabled: !id && !restoring && Boolean(user) && (!allowed || list.page !== null), onVisibilityChange: onBrandVisibilityChange })
  const notice = (message: string, retry: () => void) => message && <div className="application-admin-error"><p role="alert" className="poll-error">{message}</p><button className="application-text-button" onClick={retry}>tentar novamente</button></div>

  // Without a session the login dialog opens over the skeleton, like the polls.
  const skeleton = id ? <AdminDetailLoading /> : <AdminLoading />
  let content
  if (restoring) content = skeleton
  else if (!allowed) {
    // Signed in without permission: only say so (admins only).
    content = id
      ? <section className="section-page container"><p className="poll-empty">você não tem permissão para acessar esta área.</p></section>
      : <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title"><ListHero iconRef={heroIcon} /><p className="poll-empty">você não tem permissão para acessar esta área.</p></section>
  } else if (id) {
    content = current
      ? <ApplicationDetail key={current.id} detail={current} busy={busy} viewer={user} onNavigate={onNavigate} error={notice(actionError, () => { setActionError(''); application.retry() })}
        onSaveNotes={(notes, revision) => run(async () => {
          try { application.setDetail(await api.saveNotes(id, revision, notes)) } catch (reason) {
            // Another admin saved first: reload now, so the panel shows both notes; a failed reload offers "tentar novamente".
            if (isConflict(reason)) await api.getApplication(id).then(application.setDetail, (failure: unknown) => setActionError(messageForApiError(failure)))
            throw reason
          }
        })}
        onDecide={decision => run(async () => {
          await api.decideApplication(id, decision)
          application.setDetail(await api.getApplication(id))
        })}
        onError={reason => setActionError(messageForApiError(reason))} />
      : application.notFound ? <ApplicationNotFound list={base} onNavigate={onNavigate} />
      : application.error ? <section className="section-page container">{notice(application.error, application.retry)}</section> : <AdminDetailLoading />
  } else if (!list.page && !list.counts) {
    content = list.error ? <section className="section-page section-page--landing container"><ListHero />{notice(list.error, list.retry)}</section> : <AdminLoading />
  } else if (list.counts && adminTabs.every(t => (list.counts?.[t] ?? 0) === 0)) {
    // No application in any situation: only say so, without tabs.
    content = <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title">
      <ListHero iconRef={heroIcon} />
      <p className="poll-empty">Nenhuma candidatura ainda.</p>
    </section>
  } else {
    // Switching tabs keeps the hero and the tabs; only the list shows loading cards.
    content = <section className="section-page section-page--landing container" aria-labelledby="admin-applications-title">
      <ListHero iconRef={heroIcon} />
      <ApplicationTabs current={tab} counts={list.counts} onSelect={selectTab} />
      <div id="applications-panel" role="tabpanel" aria-label={`candidaturas: ${tab}`}>
        {notice(list.error, list.retry)}
        {!list.page
          ? !list.error && <SkeletonCards />
          : list.items.length === 0
            ? <EmptyTab tab={tab} />
            : <div className="card-list">{list.items.map(a => <ApplicationCard key={a.id} item={a} path={`${base}/${a.id}`} onNavigate={onNavigate} />)}</div>}
        {/* Lazy loading, like the polls: the next page loads as this point comes into view. */}
        {list.hasMore && <div className="card-list-loader" ref={sentinel} aria-busy={list.loadingMore}>
          {list.loadingMore && <SkeletonCards className="card-list card-list--batch-loading" />}
          {list.loadMoreError && <div className="card-list-loader__error">{notice(list.loadMoreError, list.retryMore)}</div>}
        </div>}
      </div>
    </section>
  }
  return <SectionAuthGate mode="required" authenticated={Boolean(user)} restoring={restoring} fallback={skeleton} onRequireLogin={onLogin}>{content}</SectionAuthGate>
}

import { SectionAuthGate } from '../components/SectionAuthGate'
import { SectionHero } from '../components/SectionHero'
import { PollCard } from './PollCard'
import { PollDetailLoading, PollListBatchLoading, PollLoading, PollsLandingPreview } from './PollLoadingStates'
import { PollCreate } from './PollCreate'
import { PollNotFound } from './PollNotFound'
import { PollDetail } from './PollDetail'
import { usePollList } from './usePollList'
import type { AuthenticatedUser } from './auth/api'
import type { Poll } from './pollsApi'
import { pollsBase } from './pollRoutes'

export { PollCard } from './PollCard'
export { PollDetail } from './PollDetail'
export { PollDetailLoading, PollLoading } from './PollLoadingStates'
export { PollAuditDialog, PollCloseDialog, PollErrorDialog, PollHideOptionDialog } from './PollDialogs'

interface Props { identifier: string | null; user: AuthenticatedUser | null; onLogin: () => void; onNavigate: (path: string) => void; onAudit?: (poll: Poll) => void; onError?: (message: string) => void; onBrandVisibilityChange?: (visible: boolean) => void; create?: boolean; sessionRestoring?: boolean }

export function PollsPage({ identifier, user, onLogin, onNavigate, onAudit, onError, onBrandVisibilityChange, create = false, sessionRestoring = false }: Props) {
  const { polls, poll, setPoll, error, notFound, listPage, loadingMore, listLoadError, routeLoading, unauthenticatedLanding, transitioningToDetail, brandIcon, pollListSentinel, registerPollCard } = usePollList({ identifier, create, userId: user?.id ?? null, sessionRestoring, requestKey: `${identifier ?? 'list'}:${identifier ? user?.id ?? '' : ''}`, onBrandVisibilityChange })
  if (create) return <PollCreate user={user} onNavigate={onNavigate} />
  if (unauthenticatedLanding) return <SectionAuthGate mode="required" authenticated={Boolean(user)} restoring={sessionRestoring} fallback={<PollLoading />} onRequireLogin={onLogin}>{null}</SectionAuthGate>
  if (routeLoading) {
    if (identifier) return <div className="poll-route-transition">{transitioningToDetail && <PollsLandingPreview polls={polls} showCreate={user?.member_type === 'admin'} />}<PollDetailLoading /></div>
    return <PollLoading />
  }
  if (notFound) return <PollNotFound list={pollsBase()} onNavigate={onNavigate} />
  if (error) return identifier
    ? <section className="section-page container"><p className="poll-error">{error}</p></section>
    // The list keeps the section's face, like the other sections.
    : <section className="section-page section-page--landing container" aria-labelledby="polls-title"><SectionHero section="polls" titleId="polls-title" /><p className="poll-error">{error}</p></section>
  if (identifier && poll?.slug === identifier) return <PollDetail poll={poll} user={user} onLogin={onLogin} onAudit={() => onAudit?.(poll)} onError={onError} onNavigate={onNavigate} onUpdated={setPoll} />
  const base = pollsBase()
  const canCreate = user?.member_type === 'admin'
  return <section className="section-page section-page--landing container" aria-labelledby="polls-title">
    <SectionHero section="polls" titleId="polls-title" iconRef={brandIcon}>{canCreate && <button className="poll-create-button" type="button" aria-label="Nova enquete" title="Nova enquete" onClick={() => onNavigate(`${base}/new`)}>+</button>}</SectionHero>
    {polls.length === 0 ? <p className="poll-empty">Ainda não há enquetes.</p> : <>
      <div className="card-list">{polls.map((item) => <PollCard item={item} path={`${base}/${item.slug}`} onNavigate={onNavigate} cardRef={(node) => registerPollCard(item.id, node)} key={item.id} />)}</div>
      {listPage.has_more && <div className="card-list-loader" ref={pollListSentinel} aria-busy={loadingMore}>
        {loadingMore && <PollListBatchLoading />}
        {listLoadError && <p className="poll-error card-list-loader__error" role="alert">{listLoadError}</p>}
      </div>}
    </>}
  </section>
}

import { SectionHero } from '../components/SectionHero'
import { SectionDetailSkeleton, SectionListSkeleton, Shine, SkeletonCards } from '../components/SectionSkeletons'
import { PollCard } from './PollCard'
import type { Poll } from './pollsApi'
import { pollsBase } from './pollRoutes'

export function PollLoading() {
  return <SectionListSkeleton section="polls" label="Carregando enquete…" />
}

export function PollListBatchLoading() {
  return <SkeletonCards className="poll-list poll-list--batch-loading" />
}

/** Mesmo cabeçalho da enquete (status, pergunta, tags, data) e as opções com medidor. */
export function PollDetailLoading() {
  return <SectionDetailSkeleton label="Carregando enquete…">
    <div className="section-heading" aria-hidden="true">
      <Shine className="skeleton__eyebrow" />
      <Shine className="skeleton__detail-title" />
      <div className="skeleton__tags">
        <Shine className="skeleton__tag" />
        <Shine className="skeleton__tag" />
        <Shine className="skeleton__tag" />
      </div>
      <Shine className="skeleton__detail-date" />
    </div>
    <div className="poll-options" aria-hidden="true">{[0, 1, 2, 3].map((index) => <div className="poll-option skeleton-option" key={index}>
      <Shine className="skeleton__option-check" />
      <span className="skeleton__option-content"><Shine className="skeleton__option-title" /><Shine className="skeleton__option-meta" /></span>
      <span className="skeleton__option-meter"><span className="skeleton__shine" /></span>
    </div>)}</div>
  </SectionDetailSkeleton>
}

export function PollsLandingPreview({ polls, showCreate }: { polls: Poll[]; showCreate: boolean }) {
  const base = pollsBase()
  return <section className="section-page section-page--landing container poll-route-transition__outgoing" aria-hidden="true">
    <SectionHero section="polls">{showCreate && <span className="poll-create-button" aria-hidden="true">+</span>}</SectionHero>
    {polls.length > 0 && <div className="poll-list">{polls.map((item) => <PollCard item={item} path={`${base}/${item.slug}`} onNavigate={() => undefined} key={item.id} />)}</div>}
  </section>
}

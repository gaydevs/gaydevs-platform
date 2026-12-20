import { followInternalLink } from '../components/internalLink'

/** Unknown poll (old link, typo or removed): same shape as the platform 404, with the way back to the list instead of a retry. */
export function PollNotFound({ list, onNavigate }: { list: string; onNavigate: (path: string) => void }) {
  return <section className="section-page container" aria-labelledby="poll-not-found-title">
    <div className="section-heading">
      <p className="section-eyebrow">404</p>
      <h1 id="poll-not-found-title">enquete não encontrada</h1>
    </div>
    <a className="action-link" href={list} onClick={(event) => followInternalLink(event, list, onNavigate)}>voltar para as enquetes</a>
  </section>
}

import { followInternalLink } from '../components/internalLink'

/** Any path that is not a platform page (routes.ts): say so and offer the way home. */
export function NotFoundPage({ home, onNavigate }: { home: string; onNavigate: (path: string) => void }) {
  return <section className="section-page container" aria-labelledby="not-found-title">
    <div className="section-heading">
      <p className="section-eyebrow">404</p>
      <h1 id="not-found-title">página não encontrada</h1>
    </div>
    <a className="action-link" href={home} onClick={(event) => followInternalLink(event, home, onNavigate)}>ir para o início</a>
  </section>
}

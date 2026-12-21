import { followInternalLink } from './internalLink'

interface Props { titleId: string; title: string; href: string; linkLabel: string; onNavigate: (path: string) => void }

/** The platform 404: eyebrow, what was not found and the way back. */
export function NotFound({ titleId, title, href, linkLabel, onNavigate }: Props) {
  return <section className="section-page container" aria-labelledby={titleId}>
    <div className="section-heading">
      <p className="section-eyebrow">404</p>
      <h1 id={titleId}>{title}</h1>
    </div>
    <a className="action-link" href={href} onClick={(event) => followInternalLink(event, href, onNavigate)}>{linkLabel}</a>
  </section>
}

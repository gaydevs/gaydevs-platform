/** One row of the application form: emoji, label, value and an optional link for the value. */
export type ReviewItem = [emoji: string, label: string, value: string, href?: string]

/**
 * The application form with the rainbow border: name and e-mail head it, then one row per answer.
 * The candidate sees it on "tudo pronto?" and the admin reviews the same form (without the header,
 * since the page title already names the person).
 */
export function ApplicationReviewCard({ header, items, label, listLabel }: { header?: { name: string; email: string }; items: ReviewItem[]; label: string; listLabel: string }) {
  return <section className="application-review" aria-label={label}>
    {header && <header className="application-review__header">
      <h2>{header.name || '—'}</h2>
      <p>{header.email || '—'}</p>
    </header>}
    <dl className="application-review__list" aria-label={listLabel}>{items.map(([emoji, itemLabel, value, href]) => <div className="application-review__row" key={itemLabel}>
      <dt><span aria-hidden="true">{emoji}</span> {itemLabel}</dt>
      <dd>{href ? <a className="poll-inline-link" href={href} {...(href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{value}</a> : value}</dd>
    </div>)}</dl>
  </section>
}

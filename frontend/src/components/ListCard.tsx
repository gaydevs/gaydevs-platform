import { useId, type MouseEvent, type ReactNode } from 'react'

interface ListCardProps {
  path: string
  onNavigate: (path: string) => void
  /** Usually a StatusLabel. */
  status: ReactNode
  title: ReactNode
  /** When it happened ("iniciada há 3 dias", "enviada agora"). */
  time?: ReactNode
  /** One line with what helps decide whether to open it. */
  meta?: ReactNode
  /** Controls in the top right corner (e.g. the suggestions menu). */
  actions?: ReactNode
  compact?: boolean
  cardRef?: (node: HTMLElement | null) => void
}

/**
 * Card of a list (polls, applications): status, title, time and meta. A native link to `path`, named by the title,
 * covers the card: the browser handles the context menu (copy, open in a new tab), Ctrl/⌘/Shift and middle clicks
 * and the keyboard; a plain click navigates inside the app. Links in the title and the actions stay above it.
 */
export function ListCard({ path, onNavigate, status, title, time, meta, actions, compact = false, cardRef }: ListCardProps) {
  const titleId = useId()
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(path)
  }
  const classes = ['list-card', compact && 'list-card--compact', actions && 'list-card--with-actions'].filter(Boolean).join(' ')

  return <article ref={cardRef} className={classes}>
    <a className="list-card__link" href={path} aria-labelledby={titleId} onClick={handleClick} />
    {status}
    <h2 id={titleId}>{title}</h2>
    {time && <span className="list-card__time">{time}</span>}
    {meta && <p>{meta}</p>}
    {actions}
  </article>
}

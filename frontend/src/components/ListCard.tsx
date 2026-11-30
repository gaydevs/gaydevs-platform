import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'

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
 * Card of a list (polls, applications): status, title, time and meta, opening `path` on click or Enter/Space.
 * Links inside the title keep working. Ctrl/⌘ or middle click open the item in a new tab.
 */
export function ListCard({ path, onNavigate, status, title, time, meta, actions, compact = false, cardRef }: ListCardProps) {
  const openInNewTab = () => window.open(path, '_blank', 'noopener')
  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('a, button')) return
    if (event.metaKey || event.ctrlKey) { openInNewTab(); return }
    if (event.button !== 0 || event.shiftKey || event.altKey) return
    onNavigate(path)
  }
  const handleAuxClick = (event: MouseEvent<HTMLElement>) => {
    if (event.button === 1 && !(event.target as HTMLElement).closest('a, button')) openInNewTab()
  }
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onNavigate(path)
  }
  const classes = ['list-card', compact && 'list-card--compact', actions && 'list-card--with-actions'].filter(Boolean).join(' ')

  return <article ref={cardRef} className={classes} role="link" tabIndex={0} onClick={handleClick} onAuxClick={handleAuxClick} onKeyDown={handleKeyDown}>
    {status}
    <h2>{title}</h2>
    {time && <span className="list-card__time">{time}</span>}
    {meta && <p>{meta}</p>}
    {actions}
  </article>
}

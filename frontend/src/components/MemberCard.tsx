import { useId, type ReactNode } from 'react'
import { MemberAvatar } from './MemberAvatar'
import { followInternalLink } from './internalLink'
import { Shine } from './SectionSkeletons'

interface MemberCardProps {
  name: string
  /** Endereço da página do gdev; vira um link de verdade cobrindo o card. */
  path: string
  onNavigate: (path: string) => void
  /** Linha abaixo do nome (status, papel...), opcional. */
  secondary?: ReactNode
}

/** Card de um gdev: avatar com iniciais, nome e uma linha opcional. Uso avulso ou dentro do MemberPicker. */
export function MemberCard({ name, path, onNavigate, secondary }: MemberCardProps) {
  const titleId = useId()
  return <article className="list-card member-card">
    <a className="list-card__link" href={path} aria-labelledby={titleId} onClick={event => followInternalLink(event, path, onNavigate)} />
    <MemberAvatar name={name} />
    <span className="member-card__body">
      <h2 id={titleId}>{name}</h2>
      {secondary}
    </span>
  </article>
}

/** Card de carregamento com a geometria do real. */
export function MemberCardSkeleton({ withMeta = true }: { withMeta?: boolean }) {
  return <div className="list-card member-card skeleton-card">
    <Shine className="member-avatar skeleton__avatar" />
    <span className="member-card__body"><Shine className="skeleton__member-name" />{withMeta && <Shine className="skeleton__member-meta" />}</span>
  </div>
}

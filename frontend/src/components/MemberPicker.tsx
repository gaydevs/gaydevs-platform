import { useId, type MouseEvent, type ReactNode } from 'react'
import { memberInitials } from './memberInitials'
import { Shine } from './SectionSkeletons'

export function MemberAvatar({ name }: { name: string }) {
  return <span className="member-avatar" aria-hidden="true">{memberInitials(name)}</span>
}

interface PickerMember { id: string; name: string }

interface MemberPickerProps<T extends PickerMember> {
  /** Já em ordem alfabética (useMemberList ordena). */
  members: T[]
  /** Endereço da página de cada gdev; vira um link de verdade (clique do meio e Ctrl/⌘ abrem em nova aba). */
  path: (member: T) => string
  onNavigate: (path: string) => void
  /** Linha abaixo do nome (status, tipo...), opcional. */
  secondary?: (member: T) => ReactNode
  /** Rótulo da lista para leitores de tela. */
  label: string
  emptyMessage?: string
}

function MemberCard<T extends PickerMember>({ member, path, onNavigate, secondary }: { member: T; path: string; onNavigate: (path: string) => void; secondary?: ReactNode }) {
  const titleId = useId()
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(path)
  }
  return <article className="list-card member-card">
    <a className="list-card__link" href={path} aria-labelledby={titleId} onClick={handleClick} />
    <MemberAvatar name={member.name} />
    <span className="member-card__body">
      <h2 id={titleId}>{member.name}</h2>
      {secondary}
    </span>
  </article>
}

/**
 * Seleção de gdevs em cards alfabéticos com iniciais e nome (admin de usuários; as Anotações adotam o mesmo
 * componente quando forem retomadas). Cuida da lista, do vazio e do esqueleto; carregar e atualizar é do useMemberList.
 */
export function MemberPicker<T extends PickerMember>({ members, path, onNavigate, secondary, label, emptyMessage = 'Nenhum gdev encontrado.' }: MemberPickerProps<T>) {
  if (members.length === 0) return <p className="poll-empty">{emptyMessage}</p>
  return <div className="card-list member-list" role="list" aria-label={label}>
    {members.map(member => <div role="listitem" key={member.id} className="member-list__item">
      <MemberCard member={member} path={path(member)} onNavigate={onNavigate} secondary={secondary?.(member)} />
    </div>)}
  </div>
}

/** Cards de carregamento com a geometria dos cards reais. */
export function MemberPickerSkeleton({ count = 6 }: { count?: number }) {
  return <div className="card-list member-list" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="member-list__item" key={index}>
      <div className="list-card member-card skeleton-card">
        <Shine className="member-avatar skeleton__avatar" />
        <span className="member-card__body"><Shine className="skeleton__member-name" />{index % 2 === 0 && <Shine className="skeleton__member-meta" />}</span>
      </div>
    </div>)}
  </div>
}

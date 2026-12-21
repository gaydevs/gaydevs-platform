import type { ReactNode } from 'react'
import { MemberCard, MemberCardSkeleton } from './MemberCard'

interface PickerMember { id: string; name: string }

interface MemberPickerProps<T extends PickerMember> {
  /** Já em ordem alfabética (useMemberList ordena). */
  members: T[]
  /** Endereço da página de cada gdev; vira um link de verdade (clique do meio e Ctrl/⌘ abrem em nova aba). */
  path: (member: T) => string
  onNavigate: (path: string) => void
  /** Linha abaixo do nome (status, papel...), opcional. */
  secondary?: (member: T) => ReactNode
  /** Rótulo da lista para leitores de tela. */
  label: string
  emptyMessage?: string
}

/**
 * Seleção de gdevs em cards alfabéticos com iniciais e nome (admin de membros; as Anotações adotam o mesmo
 * componente quando forem retomadas). Cuida da lista, do vazio e do esqueleto; carregar e atualizar é do useMemberList.
 */
export function MemberPicker<T extends PickerMember>({ members, path, onNavigate, secondary, label, emptyMessage = 'Nenhum gdev encontrado.' }: MemberPickerProps<T>) {
  if (members.length === 0) return <p className="poll-empty">{emptyMessage}</p>
  return <div className="card-list member-list" role="list" aria-label={label}>
    {members.map(member => <div role="listitem" key={member.id} className="member-list__item">
      <MemberCard name={member.name} path={path(member)} onNavigate={onNavigate} secondary={secondary?.(member)} />
    </div>)}
  </div>
}

/** Cards de carregamento com a geometria dos cards reais. */
export function MemberPickerSkeleton({ count = 6 }: { count?: number }) {
  return <div className="card-list member-list" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="member-list__item" key={index}>
      <MemberCardSkeleton withMeta={index % 2 === 0} />
    </div>)}
  </div>
}

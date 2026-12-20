import type { Ref } from 'react'
import { MemberPickerSkeleton } from '../../components/MemberPicker'
import { SectionDetailSkeleton, Shine, SkeletonText } from '../../components/SectionSkeletons'
import { SectionHero } from '../../components/SectionHero'
import { StatusLabel } from '../../components/StatusLabel'
import { dateTime, statusLabels } from './presentation'
import type { AdminMember, MemberChange } from './membersApi'

export function MemberStatusLabel({ status, as }: { status: AdminMember['status']; as?: 'span' | 'p' }) {
  return <StatusLabel as={as} tone={status === 'active' ? 'positive' : 'neutral'}>{statusLabels[status]}</StatusLabel>
}

export function MembersHero({ iconRef }: { iconRef?: Ref<HTMLImageElement> }) {
  return <SectionHero section="members" titleId="admin-members-title" iconRef={iconRef} />
}

/** Esqueleto da lista: o hero real e cards de gdev. Também é o fundo do login. */
export function MembersLoading() {
  return <section className="section-page section-page--landing container skeleton-list" aria-busy="true" aria-live="polite">
    <div aria-hidden="true"><MembersHero /></div>
    <MemberPickerSkeleton />
    <span className="sr-only">Carregando membros…</span>
  </section>
}

/** Esqueleto da ficha: as mesmas tags e classes da tela real, com os textos trocados por brilho. */
export function MemberDetailLoading() {
  return <SectionDetailSkeleton label="Carregando membro…" className="member-admin-detail">
    <div className="section-heading" aria-hidden="true">
      <span className="status-label"><SkeletonText width="5em" /></span>
      <h1 className="member-admin-detail__title"><Shine className="member-avatar skeleton__avatar" /><SkeletonText width="9ch" /></h1>
      <p className="poll-date-meta"><SkeletonText width="8em" /></p>
    </div>
    <div className="member-admin-layout" aria-hidden="true">
      <section className="user-history"><h2><SkeletonText width="12em" /></h2>
        <ol className="user-history__list">{[0, 1].map(index => <li className="user-history__item" key={index}><p><SkeletonText width="14em" /></p><small><SkeletonText width="18em" /></small></li>)}</ol>
      </section>
      <aside className="user-action"><Shine className="skeleton__button" /></aside>
    </div>
  </SectionDetailSkeleton>
}

export function MemberHistory({ history }: { history: MemberChange[] }) {
  return <section className="user-history" aria-labelledby="user-history-title">
    <h2 id="user-history-title">histórico de alterações</h2>
    {history.length === 0
      ? <p className="poll-empty">Nenhuma alteração registrada.</p>
      : <ol className="user-history__list">{history.map(change => <li className="user-history__item" key={change.id}>
        <p>{change.description}</p>
        <small>{change.actor_name ? `por ${change.actor_name} em ` : 'em '}<time dateTime={change.occurred_at}>{dateTime(change.occurred_at)}</time></small>
        {change.reason && <small className="user-history__reason">motivo: {change.reason}</small>}
      </li>)}</ol>}
  </section>
}

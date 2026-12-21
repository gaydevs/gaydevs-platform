import type { Ref } from 'react'
import { ChangeHistorySkeleton } from '../../components/ChangeHistory'
import { MemberPickerSkeleton } from '../../components/MemberPicker'
import { SectionDetailSkeleton, Shine, SkeletonText } from '../../components/SectionSkeletons'
import { SectionHero } from '../../components/SectionHero'
import { StatusLabel } from '../../components/StatusLabel'
import { statusLabels } from './presentation'
import type { AdminMember } from './membersApi'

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
      <div className="tag-list"><span className="tag"><SkeletonText width="6em" /></span><span className="tag"><SkeletonText width="8em" /></span></div>
    </div>
    <div className="member-admin-layout" aria-hidden="true">
      <ChangeHistorySkeleton />
      <aside className="member-action"><Shine className="skeleton__button" /><Shine className="skeleton__button" /></aside>
    </div>
  </SectionDetailSkeleton>
}

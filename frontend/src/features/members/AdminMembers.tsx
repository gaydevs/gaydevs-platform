import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { CrossAreaLink } from '../../components/CrossAreaLink'
import { FilterTabs } from '../../components/FilterTabs'
import { followInternalLink } from '../../components/internalLink'
import { ChangeHistory } from '../../components/ChangeHistory'
import { NoticeDialog } from '../../components/NoticeDialog'
import { MemberAvatar } from '../../components/MemberAvatar'
import { MemberPicker, MemberPickerSkeleton } from '../../components/MemberPicker'
import { SectionAuthGate } from '../../components/SectionAuthGate'
import { Tag, TagList } from '../../components/Tag'
import { useMemberList } from '../../components/useMemberList'
import { useSectionBrandVisibility } from '../../components/useSectionBrandVisibility'
import { ApiError, messageForApiError, type AuthenticatedUser } from '../auth/api'
import { canAccessArea } from '../auth/areaAccess'
import { elapsedPollTime } from '../pollPresentation'
import { cardMeta, memberTimeline, memberTabFromAddress, memberTabs, profileTags, statusTabLabels } from './presentation'
import { MemberDetailLoading, MemberStatusLabel, MembersHero, MembersLoading } from './AdminMembersViews'
import { changeMemberStatus, getMember, listMembers, newEventKey, type AdminMember, type MemberDetail, type MemberStatus } from './membersApi'
import { useMemberDetail } from './useMemberDetail'

const RESTRICTED = 'Área restrita. Você não tem permissão para acessar esta área.'

function UserNotFound({ list, onNavigate }: { list: string; onNavigate: (path: string) => void }) {
  return <section className="section-page container" aria-labelledby="member-not-found-title">
    <div className="section-heading">
      <p className="section-eyebrow">404</p>
      <h1 id="member-not-found-title">membro não encontrado</h1>
    </div>
    <a className="action-link" href={list} onClick={event => followInternalLink(event, list, onNavigate)}>voltar para a lista</a>
  </section>
}

const copy: Record<MemberStatus, { eyebrow: string; title: string; effect: string; button: string; confirm: string; tone: 'danger' | 'positive' }> = {
  inactive: {
    eyebrow: 'DESATIVAR', title: 'Desativar membro?', button: 'desativar membro', confirm: 'desativar', tone: 'danger',
    effect: 'A pessoa perde as sessões abertas e não consegue mais entrar até ser reativada. A alteração fica registrada no histórico.',
  },
  active: {
    eyebrow: 'REATIVAR', title: 'Reativar membro?', button: 'reativar membro', confirm: 'reativar', tone: 'positive',
    effect: 'A pessoa volta a poder entrar na plataforma, mas precisa entrar de novo: as sessões antigas não são restauradas. A alteração fica registrada no histórico.',
  },
}

/** Ficha de um membro: status atual, ação de ativar/desativar com confirmação e o histórico de alterações. */
function UserSheet({ detail, viewer, selfId, busy, onNavigate, onConfirmStatus }: { detail: MemberDetail; viewer: AuthenticatedUser | null; onNavigate: (path: string) => void; selfId: string; busy: boolean; onConfirmStatus: (target: MemberStatus, eventKey: string, reason: string, reviewed: AdminMember) => Promise<void> }) {
  const { user, profile, history } = detail
  const [asking, setAsking] = useState<MemberStatus | null>(null)
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState('')
  // Uma chave por pergunta: se a confirmação falhar e a pessoa tentar de novo, é a mesma ação, com o mesmo motivo
  // e sobre a mesma versão do membro que a pessoa viu ao abrir o diálogo (se mudou nesse meio-tempo, o servidor recusa).
  const eventKey = useRef('')
  const reviewed = useRef<AdminMember>(user)
  const sentReason = useRef<string | null>(null)
  const [locked, setLocked] = useState(false)
  const target: MemberStatus = user.status === 'active' ? 'inactive' : 'active'
  const own = user.id === selfId
  const text = copy[target]
  const ask = () => { eventKey.current = newEventKey(); reviewed.current = user; sentReason.current = null; setLocked(false); setReason(''); setAsking(target) }
  const confirm = (to: MemberStatus) => {
    sentReason.current ??= reason
    setLocked(true)
    return onConfirmStatus(to, eventKey.current, sentReason.current, reviewed.current)
  }

  return <section className="section-page container member-admin-detail" aria-labelledby="member-title">
    <div className="section-heading">
      <MemberStatusLabel status={user.status} as="p" />
      <h1 id="member-title" className="member-admin-detail__title"><MemberAvatar name={user.name} /><span>{user.name}</span></h1>
      <TagList label="informações do membro">
        {profileTags(user, profile, timestamp => elapsedPollTime(timestamp, null, 'último acesso')).map(tag => <Tag key={tag.key} tone={tag.tone}>{tag.text}</Tag>)}
      </TagList>
    </div>
    <div className="member-admin-layout">
      <ChangeHistory history={memberTimeline(history, profile)} />
      <aside className="member-action" aria-label="ações">
        {profile.applicant_id && <CrossAreaLink viewer={viewer} area="applicants" id={profile.applicant_id} onNavigate={onNavigate}>ver candidatura</CrossAreaLink>}
        <button className="action-link action-link--secondary" type="button" disabled={busy} onClick={own ? () => setRefusing(true) : ask}>{text.button}</button>
      </aside>
    </div>
    {refusing && <NoticeDialog section="members" wordmark="/gdevs/members/deactivate" eyebrow="DESATIVAR" title="Não é possível desativar" onClose={() => setRefusing(false)}>
      <p>Você não pode desativar a si mesmo.</p>
    </NoticeDialog>}
    {asking && <ConfirmDialog section="members" wordmark={`/gdevs/members/${asking === 'inactive' ? 'deactivate' : 'activate'}`} eyebrow={copy[asking].eyebrow} title={copy[asking].title} subject={user.name}
      confirmLabel={copy[asking].confirm} tone={copy[asking].tone} onConfirm={() => confirm(asking)} errorMessage={messageForApiError} onClose={() => setAsking(null)}>
      <p>{copy[asking].effect}</p>
      <label className="member-reason"><span>motivo (opcional)</span>
        <input className="member-reason__input" type="text" maxLength={255} readOnly={locked} value={reason} onChange={event => setReason(event.target.value)} />
      </label>
    </ConfirmDialog>}
  </section>
}

/** Área administrativa de membros (/members): seleção de gdevs e a ficha de um deles, ambas mantidas atualizadas. */
export function AdminMembers({ id, user, restoring, base, onNavigate, onLogin, onBrandVisibilityChange }: { id?: string; user: AuthenticatedUser | null; restoring: boolean; base: string; onNavigate: (path: string) => void; onLogin: () => void; onBrandVisibilityChange?: (visible: boolean) => void }) {
  const allowed = canAccessArea(user, 'members')
  const [busy, setBusy] = useState(false)
  const heroIcon = useRef<HTMLImageElement>(null)
  const [tab, setTab] = useState<MemberStatus>(memberTabFromAddress)
  const selectTab = useCallback((next: MemberStatus) => {
    setTab(next)
    window.history.replaceState(null, '', next === 'active' ? base : `${base}?status=${next}`)
  }, [base])
  const list = useMemberList({ load: listMembers, enabled: allowed && !id, scope: user?.id ?? '' })
  const sheet = useMemberDetail({ enabled: allowed && Boolean(id), id, paused: busy })
  const { setDetail } = sheet
  const counts = useMemo(() => {
    const total: Record<MemberStatus, number> = { active: 0, inactive: 0 }
    for (const member of list.members ?? []) total[member.status]++
    return total
  }, [list.members])
  // Sem ninguém na aba aberta (ex.: o último inativo foi reativado), vale a principal e o endereço volta a ficar limpo.
  const shownTab: MemberStatus = list.members !== null && counts[tab] === 0 ? 'active' : tab
  // A aba guardada acompanha a exibida: se depois aparecer um inativo, a lista não pula para a aba que o endereço não mostra.
  if (shownTab !== tab) setTab(shownTab)
  useEffect(() => { if (shownTab === 'active' && new URLSearchParams(window.location.search).get('status') === 'inactive') window.history.replaceState(null, '', base) }, [shownTab, base])
  useSectionBrandVisibility({ brandRef: heroIcon, enabled: !id && !restoring && Boolean(user) && (!allowed || list.members !== null), onVisibilityChange: onBrandVisibilityChange })

  const confirmStatus = useCallback(async (target: MemberStatus, eventKey: string, reason: string, reviewed: AdminMember) => {
    setBusy(true)
    try {
      // A versão enviada é a que a pessoa viu ao confirmar; a tela só mostra o novo estado depois da resposta do servidor.
      setDetail(await changeMemberStatus(reviewed, target, eventKey, reason))
    } catch (failure) {
      // Outra pessoa alterou antes: a ficha atualiza para o estado real e a mensagem explica.
      if (failure instanceof ApiError && failure.status === 409) await getMember(reviewed.id).then(setDetail, () => undefined)
      throw failure
    } finally { setBusy(false) }
  }, [setDetail])

  const skeleton = id ? <MemberDetailLoading /> : <MembersLoading />
  const notice = (message: string, retry: () => void) => message && <div className="application-admin-error"><p role="alert" className="poll-error">{message}</p><button className="application-text-button" type="button" onClick={retry}>tentar novamente</button></div>
  let content
  if (restoring) content = skeleton
  else if (!allowed || list.forbidden || (id && sheet.forbidden)) {
    content = id
      ? <section className="section-page container"><p className="poll-empty">{RESTRICTED}</p></section>
      : <section className="section-page section-page--landing container" aria-labelledby="admin-members-title"><MembersHero iconRef={heroIcon} /><p className="poll-empty">{RESTRICTED}</p></section>
  } else if (id) {
    content = sheet.detail
      ? <UserSheet key={sheet.detail.user.id} detail={sheet.detail} viewer={user} selfId={user?.id ?? ''} busy={busy} onNavigate={onNavigate} onConfirmStatus={confirmStatus} />
      : sheet.notFound ? <UserNotFound list={base} onNavigate={onNavigate} />
      : sheet.error ? <section className="section-page container">{notice(sheet.error, sheet.retry)}</section> : <MemberDetailLoading />
  } else {
    content = <section className="section-page section-page--landing container" aria-labelledby="admin-members-title">
      <MembersHero iconRef={heroIcon} />
      {notice(list.error, list.retry)}
      {list.members === null
        ? !list.error && <div role="status" aria-busy="true" aria-label="Carregando membros"><MemberPickerSkeleton /></div>
        : <>
          <FilterTabs label="membros por situação" panelId="members-panel" current={shownTab} onSelect={selectTab}
            tabs={memberTabs.map(key => ({ key, label: statusTabLabels[key], count: counts[key] }))} />
          <div id="members-panel" role="tabpanel" aria-label={`membros: ${statusTabLabels[shownTab]}`}>
            <MemberPicker label="membros" members={list.members.filter(member => member.status === shownTab)} path={member => `${base}/${member.id}`} onNavigate={onNavigate} emptyMessage="Nenhum membro encontrado."
              secondary={member => <span className="member-card__meta">{cardMeta(member, timestamp => elapsedPollTime(timestamp, null, 'último acesso'))}</span>} />
          </div>
        </>}
    </section>
  }
  return <SectionAuthGate mode="required" authenticated={Boolean(user)} restoring={restoring} fallback={skeleton} onRequireLogin={onLogin}>{content}</SectionAuthGate>
}

import { useCallback, useRef, useState } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { followInternalLink } from '../../components/internalLink'
import { MemberAvatar, MemberPicker, MemberPickerSkeleton } from '../../components/MemberPicker'
import { SectionAuthGate } from '../../components/SectionAuthGate'
import { useMemberList } from '../../components/useMemberList'
import { useSectionBrandVisibility } from '../../components/useSectionBrandVisibility'
import { ApiError, messageForApiError, type AuthenticatedUser } from '../auth/api'
import { memberTypeLabels } from './presentation'
import { UserDetailLoading, UserHistory, UserStatusLabel, UsersHero, UsersLoading } from './AdminUsersViews'
import { changeUserStatus, getUser, listUsers, newEventKey, type UserDetail, type UserStatus } from './usersApi'
import { useUserDetail } from './useUserDetail'

const RESTRICTED = 'Área restrita. Você não tem permissão para acessar esta área.'

function UserNotFound({ list, onNavigate }: { list: string; onNavigate: (path: string) => void }) {
  return <section className="section-page container" aria-labelledby="user-not-found-title">
    <div className="section-heading">
      <p className="section-eyebrow">404</p>
      <h1 id="user-not-found-title">usuário não encontrado</h1>
    </div>
    <a className="action-link" href={list} onClick={event => followInternalLink(event, list, onNavigate)}>voltar para a lista</a>
  </section>
}

const copy: Record<UserStatus, { eyebrow: string; title: string; effect: string; button: string; confirm: string; tone: 'danger' | 'positive' }> = {
  inactive: {
    eyebrow: 'DESATIVAR', title: 'Desativar usuário?', button: 'desativar usuário', confirm: 'desativar', tone: 'danger',
    effect: 'A pessoa perde as sessões abertas e não consegue mais entrar até ser reativada. A alteração fica registrada no histórico.',
  },
  active: {
    eyebrow: 'REATIVAR', title: 'Reativar usuário?', button: 'reativar usuário', confirm: 'reativar', tone: 'positive',
    effect: 'A pessoa volta a poder entrar na plataforma, mas precisa entrar de novo: as sessões antigas não são restauradas. A alteração fica registrada no histórico.',
  },
}

/** Ficha de um usuário: status atual, ação de ativar/desativar com confirmação e o histórico de alterações. */
function UserSheet({ detail, selfId, busy, onConfirmStatus }: { detail: UserDetail; selfId: string; busy: boolean; onConfirmStatus: (target: UserStatus, eventKey: string, reason: string) => Promise<void> }) {
  const { user, history } = detail
  const [asking, setAsking] = useState<UserStatus | null>(null)
  const [reason, setReason] = useState('')
  // Uma chave por pergunta: se a confirmação falhar e a pessoa tentar de novo, é a mesma ação.
  const eventKey = useRef('')
  const target: UserStatus = user.status === 'active' ? 'inactive' : 'active'
  const own = user.id === selfId
  const text = copy[target]
  const ask = () => { eventKey.current = newEventKey(); setReason(''); setAsking(target) }

  return <section className="section-page container user-admin-detail" aria-labelledby="user-title">
    <div className="section-heading">
      <UserStatusLabel status={user.status} as="p" />
      <h1 id="user-title" className="user-admin-detail__title"><MemberAvatar name={user.name} /><span>{user.name}</span></h1>
      <p className="poll-date-meta">{memberTypeLabels[user.member_type]}</p>
    </div>
    <div className="user-admin-layout">
      <UserHistory history={history} />
      <aside className="user-action" aria-label="ações">
        {own
          ? <p className="user-action__info">Você não pode desativar a si mesmo.</p>
          : <button className={`action-link${target === 'inactive' ? ' action-link--secondary' : ''}`} type="button" disabled={busy} onClick={ask}>{text.button}</button>}
      </aside>
    </div>
    {asking && <ConfirmDialog section="users" wordmark={`/gdevs/users/${asking === 'inactive' ? 'deactivate' : 'activate'}`} eyebrow={copy[asking].eyebrow} title={copy[asking].title} subject={user.name}
      confirmLabel={copy[asking].confirm} tone={copy[asking].tone} onConfirm={() => onConfirmStatus(asking, eventKey.current, reason)} errorMessage={messageForApiError} onClose={() => setAsking(null)}>
      <p>{copy[asking].effect}</p>
      <label className="user-reason"><span>motivo (opcional)</span>
        <input className="user-reason__input" type="text" maxLength={255} value={reason} onChange={event => setReason(event.target.value)} />
      </label>
    </ConfirmDialog>}
  </section>
}

/** Área administrativa de usuários (/users): seleção de gdevs e a ficha de um deles, ambas mantidas atualizadas. */
export function AdminUsers({ id, user, restoring, base, onNavigate, onLogin, onBrandVisibilityChange }: { id?: string; user: AuthenticatedUser | null; restoring: boolean; base: string; onNavigate: (path: string) => void; onLogin: () => void; onBrandVisibilityChange?: (visible: boolean) => void }) {
  const allowed = user?.member_type === 'admin'
  const [busy, setBusy] = useState(false)
  const heroIcon = useRef<HTMLImageElement>(null)
  const list = useMemberList({ load: listUsers, enabled: allowed && !id, scope: user?.id ?? '' })
  const sheet = useUserDetail({ enabled: allowed && Boolean(id), id, paused: busy })
  const { setDetail } = sheet
  useSectionBrandVisibility({ brandRef: heroIcon, enabled: !id && !restoring && Boolean(user) && (!allowed || list.members !== null), onVisibilityChange: onBrandVisibilityChange })

  const confirmStatus = useCallback(async (target: UserStatus, eventKey: string, reason: string) => {
    const current = sheet.detail
    if (!current) return
    setBusy(true)
    try {
      // A tela só mostra o novo estado depois da resposta do servidor.
      setDetail(await changeUserStatus(current.user, target, eventKey, reason))
    } catch (failure) {
      // Outra pessoa alterou antes: a ficha atualiza para o estado real e a mensagem explica.
      if (failure instanceof ApiError && failure.status === 409) await getUser(current.user.id).then(setDetail, () => undefined)
      throw failure
    } finally { setBusy(false) }
  }, [setDetail, sheet.detail])

  const skeleton = id ? <UserDetailLoading /> : <UsersLoading />
  const notice = (message: string, retry: () => void) => message && <div className="application-admin-error"><p role="alert" className="poll-error">{message}</p><button className="application-text-button" type="button" onClick={retry}>tentar novamente</button></div>
  let content
  if (restoring) content = skeleton
  else if (!allowed || list.forbidden) {
    content = id
      ? <section className="section-page container"><p className="poll-empty">{RESTRICTED}</p></section>
      : <section className="section-page section-page--landing container" aria-labelledby="admin-users-title"><UsersHero iconRef={heroIcon} /><p className="poll-empty">{RESTRICTED}</p></section>
  } else if (id) {
    content = sheet.detail
      ? <UserSheet key={sheet.detail.user.id} detail={sheet.detail} selfId={user?.id ?? ''} busy={busy} onConfirmStatus={confirmStatus} />
      : sheet.notFound ? <UserNotFound list={base} onNavigate={onNavigate} />
      : sheet.error ? <section className="section-page container">{notice(sheet.error, sheet.retry)}</section> : <UserDetailLoading />
  } else {
    content = <section className="section-page section-page--landing container" aria-labelledby="admin-users-title">
      <UsersHero iconRef={heroIcon} />
      {notice(list.error, list.retry)}
      {list.members === null
        ? !list.error && <div role="status" aria-busy="true" aria-label="Carregando usuários"><MemberPickerSkeleton /></div>
        : <MemberPicker label="usuários" members={list.members} path={member => `${base}/${member.id}`} onNavigate={onNavigate} emptyMessage="Nenhum usuário encontrado."
          secondary={member => <span className="member-card__meta"><UserStatusLabel status={member.status} /> · {memberTypeLabels[member.member_type]}</span>} />}
    </section>
  }
  return <SectionAuthGate mode="required" authenticated={Boolean(user)} restoring={restoring} fallback={skeleton} onRequireLogin={onLogin}>{content}</SectionAuthGate>
}

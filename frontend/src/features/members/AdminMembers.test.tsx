// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ApiError } from '../auth/api'
import { AdminMembers } from './AdminMembers'
import * as api from './membersApi'
import type { AdminMember, MemberDetail } from './membersApi'

vi.mock('./membersApi', () => ({ listMembers: vi.fn(), getMember: vi.fn(), changeMemberStatus: vi.fn(), newEventKey: vi.fn(() => 'key-1') }))
afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); vi.resetAllMocks(); vi.mocked(api.newEventKey).mockReturnValue('key-1') })

const admin = { id: 'admin', name: 'Dani Admin', member_type: 'admin' }
const ana: AdminMember = { id: 'ana', name: 'Ana Souza', status: 'active', member_type: 'member', row_version: 1 }
const bruno: AdminMember = { id: 'bruno', name: 'Bruno Lima', status: 'inactive', member_type: 'member', row_version: 3 }
const profile: MemberDetail['profile'] = { applicant_id: null, member_since: '2026-03-10T12:00:00Z', deactivated_at: null, last_seen_at: null }
const detailOf = (user: AdminMember, history: MemberDetail['history'] = [], extra: Partial<MemberDetail['profile']> = {}): MemberDetail => ({ user, profile: { ...profile, ...extra }, history })
const change = (id: number, description: string, reason: string | null = null) => ({
  id, operation_id: `op-${id}`, field: 'status', label: 'Status', old_value: 'active', new_value: 'inactive', description, reason,
  actor_name: 'Dani Admin', occurred_at: '2026-12-19T12:30:00Z',
})
const renderList = (user: typeof admin | { id: string; name: string; member_type: string } | null = admin, onLogin = vi.fn(), onNavigate = vi.fn()) =>
  render(<AdminMembers user={user} restoring={false} base="/platform/members" onNavigate={onNavigate} onLogin={onLogin} />)
const renderSheet = (id = 'ana', user = admin) => render(<AdminMembers id={id} user={user} restoring={false} base="/platform/members" onNavigate={vi.fn()} onLogin={vi.fn()} />)

test('without a session the login opens over the list skeleton and nothing is requested', () => {
  const onLogin = vi.fn()
  renderList(null, onLogin)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando membros…')).toBeInTheDocument()
  expect(screen.getByText('/gdevs/members')).toBeVisible()
  expect(document.querySelectorAll('.skeleton-list .member-card.skeleton-card').length).toBeGreaterThan(0)
  expect(api.listMembers).not.toHaveBeenCalled()
})

test('without a session on one user the login opens over the sheet skeleton', () => {
  const onLogin = vi.fn()
  render(<AdminMembers id="ana" user={null} restoring={false} base="/platform/members" onNavigate={vi.fn()} onLogin={onLogin} />)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando membro…')).toBeInTheDocument()
  expect(document.querySelector('.section-hero')).not.toBeInTheDocument()
  expect(api.getMember).not.toHaveBeenCalled()
})

test('a member who is not an admin only sees the restricted area notice', () => {
  renderList({ id: 'm', name: 'Membro', member_type: 'member' })
  expect(screen.getByText(/Área restrita/)).toBeVisible()
  expect(api.listMembers).not.toHaveBeenCalled()
  cleanup()
  renderSheet('ana', { id: 'm', name: 'Membro', member_type: 'member' } as typeof admin)
  expect(screen.getByText(/Área restrita/)).toBeVisible()
  expect(api.getMember).not.toHaveBeenCalled()
})

test('the server refusing the list (403) also shows the restricted area', async () => {
  vi.mocked(api.listMembers).mockRejectedValue(new ApiError('Proibido', 403))
  renderList()
  expect(await screen.findByText(/Área restrita/)).toBeVisible()
})

test('the admin sees the members alphabetically with each linking to its sheet; the status is the open tab, not repeated on the cards', async () => {
  vi.mocked(api.listMembers).mockResolvedValue([bruno, ana, { ...ana, id: 'caio', name: 'Caio Alves' }])
  const onNavigate = vi.fn()
  renderList(admin, vi.fn(), onNavigate)

  const cards = await screen.findAllByRole('listitem')
  expect(cards.map(card => within(card).getByRole('heading').textContent)).toEqual(['Ana Souza', 'Caio Alves'])
  expect(within(cards[0]).queryByText('ativo')).not.toBeInTheDocument()
  expect(within(cards[0]).getByText('AS')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: /inativos/ }))
  expect(within(screen.getByRole('listitem')).queryByText('inativo')).not.toBeInTheDocument()
  const link = screen.getByRole('link', { name: 'Bruno Lima' })
  expect(link).toHaveAttribute('href', '/platform/members/bruno')
  fireEvent.click(link)
  expect(onNavigate).toHaveBeenCalledWith('/platform/members/bruno')
  expect(screen.queryByText(/@/)).not.toBeInTheDocument()
})

test('only the admin role is highlighted; a regular gdev is just a member, never labelled as a type', async () => {
  const dani: AdminMember = { id: 'dani', name: 'Dani Admin', status: 'active', member_type: 'admin', row_version: 1 }
  vi.mocked(api.listMembers).mockResolvedValue([ana, dani])
  renderList()
  const cards = await screen.findAllByRole('listitem')
  expect(within(cards[1]).getByText(/^admin · /)).toBeInTheDocument()
  expect(screen.queryByText(/membro$/)).not.toBeInTheDocument()
  expect(cards[0]).not.toHaveTextContent('admin')
})

test('each card shows the last access, beside the admin role when there is one; never signed in says so', async () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
  vi.mocked(api.listMembers).mockResolvedValue([
    { ...ana, last_seen_at: daysAgo(3) },
    { id: 'dani', name: 'Dani Admin', status: 'active', member_type: 'admin', row_version: 1, last_seen_at: daysAgo(1) },
    { ...ana, id: 'zeca', name: 'Zeca Novo', last_seen_at: null },
  ])
  renderList()
  const cards = await screen.findAllByRole('listitem')
  expect(within(cards[0]).getByText('último acesso há 3 dias')).toBeInTheDocument()
  expect(within(cards[1]).getByText('admin · último acesso há 1 dia')).toBeInTheDocument()
  expect(within(cards[2]).getByText('nunca acessou')).toBeInTheDocument()
})

test('a failure loading the list is shown with a way to try again', async () => {
  vi.mocked(api.listMembers).mockRejectedValueOnce(new ApiError('x', 500)).mockResolvedValue([ana])
  renderList()
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os gdevs.')
  await userEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('link', { name: 'Ana Souza' })).toBeInTheDocument()
})

test('the sheet shows the status, the history most recent first and the action', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(ana, [change(2, 'Status: Inativo → Ativo'), change(1, 'Status: Ativo → Inativo', 'Pediu para sair')]))
  renderSheet()

  expect(await screen.findByRole('heading', { level: 1, name: /Ana Souza/ })).toBeVisible()
  const items = within(screen.getByRole('region', { name: 'histórico' })).getAllByRole('listitem')
  expect(items.map(item => item.querySelector('h3')?.textContent)).toEqual(['Status: Inativo → Ativo', 'Status: Ativo → Inativo', 'Entrou como membro'])
  expect(items[0]).toHaveTextContent('por Dani Admin')
  expect(items[1]).toHaveTextContent('motivo: Pediu para sair')
  expect(screen.getByRole('button', { name: 'desativar membro' })).toBeEnabled()
})

test('the sheet tags: admin role, since when and last access; a regular member has no admin tag', async () => {
  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf({ ...ana, id: 'dani', name: 'Dani Admin', member_type: 'admin' }, [], { applicant_id: 'app-1', last_seen_at: new Date(Date.now() - 3 * 86_400_000).toISOString() }))
  const { unmount } = renderSheet('dani')
  const tags = await screen.findByRole('group', { name: 'informações do membro' })
  expect(within(tags).getByText('admin')).toHaveClass('tag', 'tag--info')
  expect(screen.getByRole('link', { name: 'ver candidatura' })).toHaveAttribute('href', '/applicants/app-1')
  expect(within(tags).queryByText('veio de candidatura')).not.toBeInTheDocument()
  expect(within(tags).getByText('desde 03/2026')).toBeInTheDocument()
  expect(within(tags).getByText('último acesso há 3 dias')).toBeInTheDocument()
  expect(within(tags).queryByText(/inativo desde/)).not.toBeInTheDocument()
  unmount()

  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(ana))
  renderSheet()
  const memberTags = await screen.findByRole('group', { name: 'informações do membro' })
  expect(within(memberTags).queryByText('admin')).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'ver candidatura' })).not.toBeInTheDocument()
  expect(within(memberTags).getByText('nunca acessou')).toBeInTheDocument()
})

test('an inactive member shows since when, and no date when the deactivation was never logged', async () => {
  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(bruno, [], { deactivated_at: new Date(2026, 11, 12, 12).toISOString() }))
  const { unmount } = renderSheet('bruno')
  expect(await screen.findByText('inativo desde 12/12/2026')).toHaveClass('tag--negative')
  unmount()
  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(bruno))
  renderSheet('bruno')
  await screen.findByRole('group', { name: 'informações do membro' })
  expect(screen.queryByText(/inativo desde/)).not.toBeInTheDocument()
})

test('the list filters by status; the inactive tab only exists while someone is inactive, and the address remembers it', async () => {
  window.history.replaceState(null, '', '/platform/members')
  vi.mocked(api.listMembers).mockResolvedValue([ana, bruno])
  renderList()
  expect(await screen.findByRole('tab', { name: /^ativos 1$/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: /^ativos 1$/ })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ana Souza' })).toBeVisible()
  expect(screen.queryByRole('link', { name: 'Bruno Lima' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('tab', { name: /^inativos 1$/ }))
  expect(screen.getByRole('link', { name: 'Bruno Lima' })).toBeVisible()
  expect(screen.queryByRole('link', { name: 'Ana Souza' })).not.toBeInTheDocument()
  expect(window.location.search).toBe('?status=inactive')
  fireEvent.click(screen.getByRole('tab', { name: /^ativos 1$/ }))
  expect(window.location.search).toBe('')
})

test('without inactive members there is no inactive tab, and an address asking for it falls back to the active one', async () => {
  window.history.replaceState(null, '', '/platform/members?status=inactive')
  vi.mocked(api.listMembers).mockResolvedValue([ana])
  renderList()
  expect(await screen.findByRole('link', { name: 'Ana Souza' })).toBeVisible()
  expect(screen.queryByRole('tab', { name: /inativos/ })).not.toBeInTheDocument()
  // O endereço é corrigido num efeito, que pode rodar depois de a lista já estar na tela.
  await waitFor(() => expect(window.location.search).toBe(''))
})

test('a member with no changes yet only has the join entry; an unknown id says it was not found', async () => {
  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(ana))
  renderSheet()
  expect(await screen.findByText('Entrou como membro')).toBeVisible()
  expect(screen.queryByText('Nenhuma alteração registrada.')).not.toBeInTheDocument()
  cleanup()

  vi.mocked(api.getMember).mockRejectedValue(new ApiError('Não encontrado', 404))
  renderSheet('nobody')
  expect(await screen.findByRole('heading', { name: 'membro não encontrado' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'voltar para a lista' })).toHaveAttribute('href', '/platform/members')
})

test('deactivating asks first, sends the version and key on screen, and shows the new state only after the server answers', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(ana))
  let answer: (detail: MemberDetail) => void = () => undefined
  vi.mocked(api.changeMemberStatus).mockReturnValue(new Promise(resolve => { answer = resolve }))
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar membro' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByRole('heading', { name: 'Desativar membro?' })).toBeVisible()
  expect(within(dialog).getByText(/perde as sessões abertas/)).toBeVisible()
  expect(api.changeMemberStatus).not.toHaveBeenCalled()

  await userEvent.type(within(dialog).getByLabelText('motivo (opcional)'), 'Pediu para sair')
  await userEvent.click(within(dialog).getByRole('button', { name: 'desativar' }))
  expect(api.changeMemberStatus).toHaveBeenCalledExactlyOnceWith(ana, 'inactive', 'key-1', 'Pediu para sair')
  // Waiting for the server: still the old state.
  expect(screen.getByRole('heading', { level: 1 })).toBeVisible()
  expect(document.querySelector('.status-label')).toHaveTextContent('ativo')

  answer(detailOf({ ...ana, status: 'inactive', row_version: 2 }, [change(1, 'Status: Ativo → Inativo', 'Pediu para sair')]))
  await waitFor(() => expect(document.querySelector('.status-label')).toHaveTextContent('inativo'))
  expect(screen.getByText('Status: Ativo → Inativo')).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'reativar membro' })).toBeVisible()
})

test('cancelling the confirmation changes nothing', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(bruno))
  renderSheet('bruno')

  await userEvent.click(await screen.findByRole('button', { name: 'reativar membro' }))
  expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Reativar membro?' })).toBeVisible()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.changeMemberStatus).not.toHaveBeenCalled()
})

test('a refused change (self or last admin) keeps the dialog open with the server message', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeMemberStatus).mockRejectedValue(new ApiError('Não é possível desativar o último admin ativo.', 422))
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar membro' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))
  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Não é possível desativar o último admin ativo.')
  expect(document.querySelector('.status-label')).toHaveTextContent('ativo')
})

test('a conflict reloads the sheet with the real state and explains it', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeMemberStatus).mockRejectedValue(new ApiError('O membro foi alterado por outra pessoa. Atualize a página.', 409))
  renderSheet()
  await userEvent.click(await screen.findByRole('button', { name: 'desativar membro' }))

  vi.mocked(api.getMember).mockResolvedValue(detailOf({ ...ana, status: 'inactive', row_version: 2 }, [change(1, 'Status: Ativo → Inativo')]))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))

  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('foi alterado por outra pessoa')
  await waitFor(() => expect(document.querySelector('.status-label')).toHaveTextContent('inativo'))
})

test('retrying the same confirmation after a failure reuses the same event key', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeMemberStatus).mockRejectedValueOnce(new ApiError('Erro', 500)).mockResolvedValue(detailOf({ ...ana, status: 'inactive', row_version: 2 }))
  vi.mocked(api.newEventKey).mockReturnValueOnce('first').mockReturnValueOnce('second')
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar membro' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))
  await within(screen.getByRole('dialog')).findByRole('alert')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))

  await waitFor(() => expect(api.changeMemberStatus).toHaveBeenCalledTimes(2))
  expect(vi.mocked(api.changeMemberStatus).mock.calls.map(call => call[2])).toEqual(['first', 'first'])
})

test('an admin cannot deactivate themselves from the sheet', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf({ ...ana, id: 'admin', name: 'Dani Admin', member_type: 'admin' }))
  renderSheet('admin')

  await userEvent.click(await screen.findByRole('button', { name: 'desativar membro' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('Você não pode desativar a si mesmo.')).toBeVisible()
  expect(api.changeMemberStatus).not.toHaveBeenCalled()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Entendi' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('a failure loading the sheet can be retried', async () => {
  vi.mocked(api.getMember).mockRejectedValueOnce(new ApiError('Erro interno.', 500)).mockResolvedValue(detailOf(ana))
  renderSheet()

  expect(await screen.findByRole('alert')).toHaveTextContent('Erro interno.')
  await userEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('heading', { level: 1, name: /Ana Souza/ })).toBeVisible()
})

test('after a failed attempt the reason is fixed and the retry sends the reason and version of the first one', async () => {
  vi.mocked(api.getMember).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeMemberStatus).mockRejectedValueOnce(new ApiError('Erro', 500)).mockResolvedValue(detailOf({ ...ana, status: 'inactive', row_version: 2 }))
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar membro' }))
  const dialog = screen.getByRole('dialog')
  await userEvent.type(within(dialog).getByLabelText('motivo (opcional)'), 'Pediu para sair')
  await userEvent.click(within(dialog).getByRole('button', { name: 'desativar' }))
  await within(dialog).findByRole('alert')
  expect(within(dialog).getByLabelText('motivo (opcional)')).toHaveAttribute('readonly')

  await userEvent.click(within(dialog).getByRole('button', { name: 'desativar' }))
  await waitFor(() => expect(api.changeMemberStatus).toHaveBeenCalledTimes(2))
  expect(vi.mocked(api.changeMemberStatus).mock.calls.map(call => [call[0], call[3]])).toEqual([[ana, 'Pediu para sair'], [ana, 'Pediu para sair']])
})

test('a refresh refused with 403 replaces the sheet with the restricted area notice', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    vi.mocked(api.getMember).mockResolvedValue(detailOf(ana))
    renderSheet()
    expect(await screen.findByRole('button', { name: 'desativar membro' })).toBeVisible()
    vi.mocked(api.getMember).mockRejectedValue(new ApiError('Proibido', 403))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await screen.findByText(/Área restrita/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'desativar membro' })).not.toBeInTheDocument()
  } finally { vi.useRealTimers() }
})

test('the history ends with when the person became a member, and where from', async () => {
  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(ana, [change(1, 'Status: Ativo → Inativo')], { applicant_id: 'app-1' }))
  const { unmount } = renderSheet()
  const items = within(await screen.findByRole('region', { name: 'histórico' })).getAllByRole('listitem')
  expect(items.map(item => item.querySelector('h3')?.textContent)).toEqual(['Status: Ativo → Inativo', 'Entrou como membro, a partir de uma candidatura'])
  expect(items[1].querySelector('time')).toHaveAttribute('datetime', '2026-03-10T12:00:00Z')
  expect(items[1]).not.toHaveTextContent('por ')
  unmount()

  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(ana))
  renderSheet()
  expect(await screen.findByText('Entrou como membro')).toBeVisible()
})

test('the timeline colours and badges follow the change: deactivation red, reactivation green, the join marker last', async () => {
  vi.mocked(api.getMember).mockResolvedValueOnce(detailOf(ana, [
    { ...change(2, 'Status: Inativo → Ativo'), new_value: 'active' },
    change(1, 'Status: Ativo → Inativo'),
  ]))
  renderSheet()
  const items = within(await screen.findByRole('region', { name: 'histórico' })).getAllByRole('listitem')
  expect(items.map(item => item.className)).toEqual(['timeline-entry commit-approved', 'timeline-entry commit-rejected', 'timeline-entry commit-created'])
  expect(items.map(item => item.querySelector('.commit-badge')?.textContent)).toEqual(['status', 'status', 'entrada'])
})

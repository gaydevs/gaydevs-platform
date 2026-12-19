// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ApiError } from '../auth/api'
import { AdminUsers } from './AdminUsers'
import * as api from './usersApi'
import type { AdminUser, UserDetail } from './usersApi'

vi.mock('./usersApi', () => ({ listUsers: vi.fn(), getUser: vi.fn(), changeUserStatus: vi.fn(), newEventKey: vi.fn(() => 'key-1') }))
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.mocked(api.newEventKey).mockReturnValue('key-1') })

const admin = { id: 'admin', name: 'Dani Admin', member_type: 'admin' }
const ana: AdminUser = { id: 'ana', name: 'Ana Souza', status: 'active', member_type: 'member', row_version: 1 }
const bruno: AdminUser = { id: 'bruno', name: 'Bruno Lima', status: 'inactive', member_type: 'member', row_version: 3 }
const detailOf = (user: AdminUser, history: UserDetail['history'] = []): UserDetail => ({ user, history })
const change = (id: number, description: string, reason: string | null = null) => ({
  id, operation_id: `op-${id}`, field: 'status', label: 'Status', old_value: 'active', new_value: 'inactive', description, reason,
  actor_name: 'Dani Admin', occurred_at: '2026-12-19T12:30:00Z',
})
const renderList = (user: typeof admin | { id: string; name: string; member_type: string } | null = admin, onLogin = vi.fn(), onNavigate = vi.fn()) =>
  render(<AdminUsers user={user} restoring={false} base="/platform/users" onNavigate={onNavigate} onLogin={onLogin} />)
const renderSheet = (id = 'ana', user = admin) => render(<AdminUsers id={id} user={user} restoring={false} base="/platform/users" onNavigate={vi.fn()} onLogin={vi.fn()} />)

test('without a session the login opens over the list skeleton and nothing is requested', () => {
  const onLogin = vi.fn()
  renderList(null, onLogin)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando usuários…')).toBeInTheDocument()
  expect(screen.getByText('/gdevs/users')).toBeVisible()
  expect(document.querySelectorAll('.skeleton-list .member-card.skeleton-card').length).toBeGreaterThan(0)
  expect(api.listUsers).not.toHaveBeenCalled()
})

test('without a session on one user the login opens over the sheet skeleton', () => {
  const onLogin = vi.fn()
  render(<AdminUsers id="ana" user={null} restoring={false} base="/platform/users" onNavigate={vi.fn()} onLogin={onLogin} />)
  expect(onLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Carregando usuário…')).toBeInTheDocument()
  expect(document.querySelector('.section-hero')).not.toBeInTheDocument()
  expect(api.getUser).not.toHaveBeenCalled()
})

test('a member who is not an admin only sees the restricted area notice', () => {
  renderList({ id: 'm', name: 'Membro', member_type: 'member' })
  expect(screen.getByText(/Área restrita/)).toBeVisible()
  expect(api.listUsers).not.toHaveBeenCalled()
  cleanup()
  renderSheet('ana', { id: 'm', name: 'Membro', member_type: 'member' } as typeof admin)
  expect(screen.getByText(/Área restrita/)).toBeVisible()
  expect(api.getUser).not.toHaveBeenCalled()
})

test('the server refusing the list (403) also shows the restricted area', async () => {
  vi.mocked(api.listUsers).mockRejectedValue(new ApiError('Proibido', 403))
  renderList()
  expect(await screen.findByText(/Área restrita/)).toBeVisible()
})

test('the admin sees every user alphabetically, inactive ones marked, each linking to its sheet', async () => {
  vi.mocked(api.listUsers).mockResolvedValue([bruno, ana])
  const onNavigate = vi.fn()
  renderList(admin, vi.fn(), onNavigate)

  const cards = await screen.findAllByRole('listitem')
  expect(cards.map(card => within(card).getByRole('heading').textContent)).toEqual(['Ana Souza', 'Bruno Lima'])
  expect(within(cards[0]).getByText('ativo')).toBeInTheDocument()
  expect(within(cards[1]).getByText('inativo')).toBeInTheDocument()
  expect(within(cards[0]).getByText('AS')).toBeInTheDocument()
  const link = screen.getByRole('link', { name: 'Bruno Lima' })
  expect(link).toHaveAttribute('href', '/platform/users/bruno')
  fireEvent.click(link)
  expect(onNavigate).toHaveBeenCalledWith('/platform/users/bruno')
  expect(screen.queryByText(/@/)).not.toBeInTheDocument()
})

test('a failure loading the list is shown with a way to try again', async () => {
  vi.mocked(api.listUsers).mockRejectedValueOnce(new ApiError('x', 500)).mockResolvedValue([ana])
  renderList()
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os gdevs.')
  await userEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('link', { name: 'Ana Souza' })).toBeInTheDocument()
})

test('the sheet shows the status, the history most recent first and the action', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf(ana, [change(2, 'Status: Inativo → Ativo'), change(1, 'Status: Ativo → Inativo', 'Pediu para sair')]))
  renderSheet()

  expect(await screen.findByRole('heading', { level: 1, name: /Ana Souza/ })).toBeVisible()
  const items = within(screen.getByRole('region', { name: 'histórico de alterações' })).getAllByRole('listitem')
  expect(items.map(item => item.querySelector('p')?.textContent)).toEqual(['Status: Inativo → Ativo', 'Status: Ativo → Inativo'])
  expect(items[0]).toHaveTextContent('por Dani Admin em')
  expect(items[1]).toHaveTextContent('motivo: Pediu para sair')
  expect(screen.getByRole('button', { name: 'desativar usuário' })).toBeEnabled()
})

test('a user with no changes yet says so; an unknown id says it was not found', async () => {
  vi.mocked(api.getUser).mockResolvedValueOnce(detailOf(ana))
  renderSheet()
  expect(await screen.findByText('Nenhuma alteração registrada.')).toBeVisible()
  cleanup()

  vi.mocked(api.getUser).mockRejectedValue(new ApiError('Não encontrado', 404))
  renderSheet('nobody')
  expect(await screen.findByRole('heading', { name: 'usuário não encontrado' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'voltar para a lista' })).toHaveAttribute('href', '/platform/users')
})

test('deactivating asks first, sends the version and key on screen, and shows the new state only after the server answers', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf(ana))
  let answer: (detail: UserDetail) => void = () => undefined
  vi.mocked(api.changeUserStatus).mockReturnValue(new Promise(resolve => { answer = resolve }))
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar usuário' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByRole('heading', { name: 'Desativar usuário?' })).toBeVisible()
  expect(within(dialog).getByText(/perde as sessões abertas/)).toBeVisible()
  expect(api.changeUserStatus).not.toHaveBeenCalled()

  await userEvent.type(within(dialog).getByLabelText('motivo (opcional)'), 'Pediu para sair')
  await userEvent.click(within(dialog).getByRole('button', { name: 'desativar' }))
  expect(api.changeUserStatus).toHaveBeenCalledExactlyOnceWith(ana, 'inactive', 'key-1', 'Pediu para sair')
  // Waiting for the server: still the old state.
  expect(screen.getByRole('heading', { level: 1 })).toBeVisible()
  expect(document.querySelector('.status-label')).toHaveTextContent('ativo')

  answer(detailOf({ ...ana, status: 'inactive', row_version: 2 }, [change(1, 'Status: Ativo → Inativo', 'Pediu para sair')]))
  await waitFor(() => expect(document.querySelector('.status-label')).toHaveTextContent('inativo'))
  expect(screen.getByText('Status: Ativo → Inativo')).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'reativar usuário' })).toBeVisible()
})

test('cancelling the confirmation changes nothing', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf(bruno))
  renderSheet('bruno')

  await userEvent.click(await screen.findByRole('button', { name: 'reativar usuário' }))
  expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Reativar usuário?' })).toBeVisible()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.changeUserStatus).not.toHaveBeenCalled()
})

test('a refused change (self or last admin) keeps the dialog open with the server message', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeUserStatus).mockRejectedValue(new ApiError('Não é possível desativar o último admin ativo.', 422))
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar usuário' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))
  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Não é possível desativar o último admin ativo.')
  expect(document.querySelector('.status-label')).toHaveTextContent('ativo')
})

test('a conflict reloads the sheet with the real state and explains it', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeUserStatus).mockRejectedValue(new ApiError('O usuário foi alterado por outra pessoa. Atualize a página.', 409))
  renderSheet()
  await userEvent.click(await screen.findByRole('button', { name: 'desativar usuário' }))

  vi.mocked(api.getUser).mockResolvedValue(detailOf({ ...ana, status: 'inactive', row_version: 2 }, [change(1, 'Status: Ativo → Inativo')]))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))

  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('foi alterado por outra pessoa')
  await waitFor(() => expect(document.querySelector('.status-label')).toHaveTextContent('inativo'))
})

test('retrying the same confirmation after a failure reuses the same event key', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf(ana))
  vi.mocked(api.changeUserStatus).mockRejectedValueOnce(new ApiError('Erro', 500)).mockResolvedValue(detailOf({ ...ana, status: 'inactive', row_version: 2 }))
  vi.mocked(api.newEventKey).mockReturnValueOnce('first').mockReturnValueOnce('second')
  renderSheet()

  await userEvent.click(await screen.findByRole('button', { name: 'desativar usuário' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))
  await within(screen.getByRole('dialog')).findByRole('alert')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'desativar' }))

  await waitFor(() => expect(api.changeUserStatus).toHaveBeenCalledTimes(2))
  expect(vi.mocked(api.changeUserStatus).mock.calls.map(call => call[2])).toEqual(['first', 'first'])
})

test('an admin cannot deactivate themselves from the sheet', async () => {
  vi.mocked(api.getUser).mockResolvedValue(detailOf({ ...ana, id: 'admin', name: 'Dani Admin', member_type: 'admin' }))
  renderSheet('admin')

  expect(await screen.findByText('Você não pode desativar a si mesmo.')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'desativar usuário' })).not.toBeInTheDocument()
})

test('a failure loading the sheet can be retried', async () => {
  vi.mocked(api.getUser).mockRejectedValueOnce(new ApiError('Erro interno.', 500)).mockResolvedValue(detailOf(ana))
  renderSheet()

  expect(await screen.findByRole('alert')).toHaveTextContent('Erro interno.')
  await userEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('heading', { level: 1, name: /Ana Souza/ })).toBeVisible()
})

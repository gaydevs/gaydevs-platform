// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentSession, logout, request } from './api'
import { useAuth } from './useAuth'

vi.mock('./api', async (importOriginal) => {
  const original = await importOriginal<typeof import('./api')>()
  return { ...original, currentSession: vi.fn(), logout: vi.fn() }
})

function AuthHarness() {
  const auth = useAuth()
  return <div>
    <span>{auth.restoring ? 'restaurando' : auth.user?.name ?? 'visitante'}</span>
    {auth.user && <button type="button" onClick={() => void auth.logout()}>sair</button>}
    <button type="button" onClick={() => void auth.refresh()}>atualizar</button>
  </div>
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

/** Every API request is refused, as after the session ended (or on a route of another kind of session). */
const refuseRequests = () => vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(null, { status: 401 })))
const refused = (path: string) => request(path).catch(() => undefined)

describe('authenticated state', () => {
  it('restores the session and clears it after logout', async () => {
    vi.mocked(currentSession).mockResolvedValue({ id: 'user-id', name: 'Gdev Exemplo' })
    vi.mocked(logout).mockResolvedValue()
    const user = userEvent.setup()

    render(<AuthHarness />)

    expect(await screen.findByText('Gdev Exemplo')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'sair' }))

    await waitFor(() => expect(screen.getByText('visitante')).toBeInTheDocument())
    expect(logout).toHaveBeenCalledOnce()
  })

  it('shows a visitor when the session endpoint returns no session', async () => {
    vi.mocked(currentSession).mockResolvedValue(null)

    render(<AuthHarness />)

    expect(await screen.findByText('visitante')).toBeInTheDocument()
    expect(screen.queryByText('restaurando')).not.toBeInTheDocument()
  })

  it('recovers as a visitor when restoring the session fails', async () => {
    vi.mocked(currentSession).mockRejectedValue(new Error('backend indisponível'))

    render(<AuthHarness />)

    expect(await screen.findByText('visitante')).toBeInTheDocument()
    expect(screen.queryByText('restaurando')).not.toBeInTheDocument()
  })

  it('refreshes the authenticated user on demand', async () => {
    vi.mocked(currentSession)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'user-id', name: 'Gdev Atualizado' })
    const user = userEvent.setup()

    render(<AuthHarness />)
    await screen.findByText('visitante')
    await user.click(screen.getByRole('button', { name: 'atualizar' }))

    expect(await screen.findByText('Gdev Atualizado')).toBeInTheDocument()
    expect(currentSession).toHaveBeenCalledTimes(2)
  })

  it('becomes a visitor when a request is refused and the session is gone', async () => {
    vi.mocked(currentSession).mockResolvedValueOnce({ id: 'user-id', name: 'Gdev Exemplo' }).mockResolvedValue(null)
    refuseRequests()
    render(<AuthHarness />)
    await screen.findByText('Gdev Exemplo')

    // Several refusals at once ask the server once.
    await act(async () => { await Promise.all([refused('polls'), refused('applications')]) })

    expect(screen.getByText('visitante')).toBeInTheDocument()
    expect(currentSession).toHaveBeenCalledTimes(2)
  })

  it('stays signed in when the refusal is about another session, like the candidate one', async () => {
    vi.mocked(currentSession).mockResolvedValue({ id: 'user-id', name: 'Gdev Exemplo' })
    refuseRequests()
    render(<AuthHarness />)
    await screen.findByText('Gdev Exemplo')

    await act(async () => { await refused('applications/session') })

    expect(screen.getByText('Gdev Exemplo')).toBeInTheDocument()
    expect(currentSession).toHaveBeenCalledTimes(2)
  })

  it('keeps a login refreshed while an older session check was still waiting', async () => {
    let answerCheck: (value: null) => void = () => undefined
    vi.mocked(currentSession)
      .mockResolvedValueOnce({ id: 'user-id', name: 'Gdev Exemplo' })
      .mockReturnValueOnce(new Promise((resolve) => { answerCheck = resolve }))
      .mockResolvedValueOnce({ id: 'user-id', name: 'Gdev Exemplo' })
    refuseRequests()
    const user = userEvent.setup()
    render(<AuthHarness />)
    await screen.findByText('Gdev Exemplo')

    // The refusal asks the server, which is slow to answer; meanwhile the person signs in again.
    const pending = refused('polls')
    await waitFor(() => expect(currentSession).toHaveBeenCalledTimes(2))
    await user.click(screen.getByRole('button', { name: 'atualizar' }))
    await waitFor(() => expect(currentSession).toHaveBeenCalledTimes(3))
    await act(async () => { answerCheck(null); await pending })

    expect(screen.getByText('Gdev Exemplo')).toBeInTheDocument()
  })

  it('keeps the user when the server cannot be asked', async () => {
    vi.mocked(currentSession).mockResolvedValueOnce({ id: 'user-id', name: 'Gdev Exemplo' }).mockRejectedValue(new Error('sem rede'))
    refuseRequests()
    render(<AuthHarness />)
    await screen.findByText('Gdev Exemplo')

    await act(async () => { await refused('polls') })

    expect(screen.getByText('Gdev Exemplo')).toBeInTheDocument()
  })
})

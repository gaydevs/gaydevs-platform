// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { AdminApplications } from './AdminApplications'
import { ApiError } from '../auth/api'
import * as api from './api'
import { emptyFields } from './presentation'
import type { Detail, Page, Summary } from './api'
import { ADMIN_REFRESH_INTERVAL_MS } from './useAdminApplications'

vi.mock('./api', () => ({ listApplications: vi.fn(), getApplication: vi.fn(), saveNotes: vi.fn(), decideApplication: vi.fn() }))
const admin = { id: 'admin', name: 'Admin', member_type: 'admin' }
const card = (id: string, name: string): Summary => ({ id, first_name: name, last_name: 'Teste', status: 'pending', submitted_at: new Date(Date.now() - 3_600_000).toISOString() })
const counts = (pending: number) => ({ pending, draft: 0, minors: 0, approved: 0, rejected: 0, others: 0 })
const page = (data: Summary[], current_page: number, last_page: number, total: number): Page => ({ data, current_page, last_page, total, status: 'pending', counts: counts(total) })
const detail: Detail = {
  id: 'candidate', status: 'pending', first_name: 'Test', last_name: 'Candidate', submitted_at: '2026-11-28T17:37:01-03:00', revision: 3,
  fields: { ...emptyFields, first_name: 'Test', last_name: 'Candidate', email: 'test@example.test' }, consents: [], admin_notes: 'nota antiga',
  whatsapp_url: null, reviewed_at: null, reviewed_by: null, notification_status: 'sent', created_at: '2026-11-28T06:40:00-03:00', email_verified_at: '2026-11-28T06:43:10-03:00',
  events: [
    { type: 'created', step: 'email', occurred_at: '2026-11-28T06:40:00-03:00', actor_name: null },
    { type: 'email_verified', step: 'otp', occurred_at: '2026-11-28T06:43:10-03:00', actor_name: null },
    { type: 'submitted', step: null, occurred_at: '2026-11-28T17:37:01-03:00', actor_name: null },
    { type: 'notes_updated', step: null, occurred_at: '2026-11-29T10:00:00-03:00', actor_name: 'Luciano' },
  ],
}

// IntersectionObserver stub: the test decides when the end of the list comes into view.
let intersect: (() => void) | null = null
beforeEach(() => {
  window.history.replaceState(null, '', '/applicants')
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe() { intersect = () => this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver) }
    disconnect() { intersect = null }
  })
})
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); intersect = null })

/**
 * Advances to the next live refresh. The interval is set in an effect, which can run after the screen already shows
 * the data; advancing before it exists would skip the refresh, so wait for it first.
 *
 * With setInterval faked, wait with vi.waitFor for anything that does not change the DOM: Testing Library's waitFor
 * polls with the faked setInterval, so it would only check again on a DOM change, and vi.getTimerCount() would count
 * its own interval. vi.waitFor polls with the real timers (each check moves the faked ones by 50ms, far from a refresh).
 */
const nextRefresh = async () => {
  await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0))
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
}

test('the list loads the next page as its end comes into view, like the polls', async () => {
  const first = Array.from({ length: 10 }, (_, index) => card(`a${index}`, `Pessoa${index}`))
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(first, 1, 2, 11)).mockResolvedValueOnce(page([card('a10', 'Ultima')], 2, 2, 11))
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('link', { name: /Pessoa0 Teste/ }, { timeout: 3000 })).toBeVisible()
  expect(screen.queryByRole('link', { name: /Ultima Teste/ })).not.toBeInTheDocument()
  // Wait until the observer is watching the end of the list, then bring it into view.
  await waitFor(() => expect(intersect).not.toBeNull())
  await act(async () => { intersect?.() })
  await waitFor(() => expect(api.listApplications).toHaveBeenCalledTimes(2))
  expect(await screen.findByRole('link', { name: /Ultima Teste/ }, { timeout: 3000 })).toBeVisible()
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 2, 10)
  expect(screen.getAllByRole('link', { name: /Teste/ })).toHaveLength(11)
  // Last page: nothing else to observe.
  expect(intersect).toBeNull()
})

test('the list refreshes on its own: new applications and tab counts show up', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.listApplications).mockResolvedValueOnce(page([card('a1', 'Ana')], 1, 1, 1))
    .mockResolvedValueOnce({ ...page([card('a1', 'Ana'), card('a2', 'Bruno')], 1, 1, 2), counts: { ...counts(2), approved: 1 } })
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('tab', { name: 'pendentes 1' })).toBeVisible()
  await nextRefresh()
  expect(await screen.findByRole('link', { name: /Bruno Teste/ })).toBeVisible()
  // One request for everything on screen (at least one page).
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 1, 10)
  expect(screen.getByRole('tab', { name: 'pendentes 2' })).toBeVisible()
  expect(screen.getByRole('tab', { name: 'aprovadas 1' })).toBeVisible()
})

test('the minors tab shows up on a refresh when someone under 18 stops at the birth date', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.listApplications).mockResolvedValueOnce(page([card('a1', 'Ana')], 1, 1, 1))
    .mockResolvedValueOnce({ ...page([card('a1', 'Ana')], 1, 1, 1), counts: { ...counts(1), minors: 1 } })
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('tab', { name: 'pendentes 1' })).toBeVisible()
  expect(screen.queryByRole('tab', { name: /menores de 18/ })).not.toBeInTheDocument()
  await nextRefresh()
  expect(await screen.findByRole('tab', { name: 'menores de 18 1' })).toBeVisible()
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['pendentes 1', 'menores de 18 1'])
})

test('with the minors tab open, a refresh that empties it keeps the tab and says so', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  window.history.replaceState(null, '', '/applicants?status=minors')
  const minor: Summary = { id: 'm1', first_name: 'Caio', last_name: 'Teste', email: 'caio@example.test', status: 'draft', submitted_at: null, current_step: 'birth_date', minor: true, updated_at: new Date(Date.now() - 3_600_000).toISOString() }
  vi.mocked(api.listApplications).mockResolvedValueOnce({ ...page([minor], 1, 1, 1), status: 'minors', counts: { ...counts(1), minors: 1 } })
    // Caio turned 18: back to "em andamento".
    .mockResolvedValueOnce({ ...page([], 1, 1, 0), status: 'minors', counts: { ...counts(1), draft: 1, minors: 0 } })
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('link', { name: /Caio Teste/ })).toBeVisible()
  await nextRefresh()
  expect(await screen.findByText('Nenhuma candidatura parada por idade agora.')).toBeVisible()
  expect(api.listApplications).toHaveBeenLastCalledWith('minors', 1, 10)
  expect(screen.getByRole('tab', { name: 'menores de 18 0' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'em andamento 1' })).toBeVisible()
})

test('the application refreshes on its own: a decision by another admin shows up', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail)
    .mockResolvedValueOnce({ ...detail, status: 'approved', reviewed_at: '2026-11-30T10:00:00-03:00', reviewed_by_name: 'Outro Admin', events: [...detail.events!, { type: 'approved', step: null, occurred_at: '2026-11-30T10:00:00-03:00', actor_name: 'Outro Admin' }] })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('button', { name: 'aprovar' })).toBeVisible()
  await nextRefresh()
  expect(await screen.findByText(/^aprovada por Outro Admin em/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'aprovar' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'registro' })).getByText('aprovada por Outro Admin')).toBeVisible()
})

test('an open confirmation closes when another admin decides first', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail)
    .mockResolvedValueOnce({ ...detail, status: 'rejected', reviewed_at: '2026-11-30T10:00:00-03:00', reviewed_by_name: 'Outro Admin' })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'aprovar' }))
  expect(screen.getByRole('dialog', { name: 'Aprovar esta candidatura?' })).toBeVisible()
  await nextRefresh()
  expect(await screen.findByText(/^recusada por Outro Admin em/)).toBeVisible()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(api.decideApplication).not.toHaveBeenCalled()
})

test('notes being typed survive a refresh and are saved against the revision the edit started from', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail).mockResolvedValueOnce({ ...detail, revision: 4, admin_notes: 'nota de outro admin' })
  vi.mocked(api.saveNotes).mockRejectedValue(new Error('Candidatura alterada. Atualize a página.'))
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  const notes = await screen.findByRole('textbox', { name: 'observações internas' })
  expect(notes).toHaveValue('nota antiga')
  fireEvent.change(notes, { target: { value: 'minha nota' } })
  await nextRefresh()
  await waitFor(() => expect(api.getApplication).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('textbox', { name: 'observações internas' })).toHaveValue('minha nota')
  fireEvent.click(screen.getByRole('button', { name: 'salvar observações' }))
  // Revision 3: the other admin's change (revision 4) makes this save a conflict instead of overwriting it.
  await waitFor(() => expect(api.saveNotes).toHaveBeenCalledWith('candidate', 3, 'minha nota'))
  expect(await screen.findByRole('alert')).toBeVisible()
})

test('untouched notes follow the refresh', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail).mockResolvedValueOnce({ ...detail, revision: 4, admin_notes: 'nota de outro admin' })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('textbox', { name: 'observações internas' })).toHaveValue('nota antiga')
  await nextRefresh()
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'observações internas' })).toHaveValue('nota de outro admin'))
})

test('a list that fails to load says why and loads again on request', async () => {
  vi.mocked(api.listApplications).mockRejectedValueOnce(new ApiError('Servidor ocupado.', 503)).mockResolvedValueOnce(page([card('a1', 'Ana')], 1, 1, 1))
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Servidor ocupado.')
  fireEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('link', { name: /Ana Teste/ })).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('a next page that fails to load says so under the list, keeping what is there', async () => {
  const first = Array.from({ length: 10 }, (_, index) => card(`a${index}`, `Pessoa${index}`))
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(first, 1, 2, 11)).mockRejectedValueOnce(new ApiError('Falha ao carregar mais.', 503))
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('link', { name: /Pessoa0 Teste/ })).toBeVisible()
  await waitFor(() => expect(intersect).not.toBeNull())
  await act(async () => { intersect?.() })
  expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao carregar mais.')
  expect(screen.getAllByRole('link', { name: /Teste/ })).toHaveLength(10)
  // After a failure the end of the list is no longer watched, so it does not retry in a loop.
  expect(intersect).toBeNull()
})

test('"tentar novamente" under the list loads the page that failed', async () => {
  const first = Array.from({ length: 10 }, (_, index) => card(`a${index}`, `Pessoa${index}`))
  vi.mocked(api.listApplications).mockResolvedValueOnce(page(first, 1, 2, 11)).mockRejectedValueOnce(new ApiError('Falha ao carregar mais.', 503))
    .mockResolvedValueOnce(page([card('a10', 'Ultima')], 2, 2, 11))
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('link', { name: /Pessoa0 Teste/ })).toBeVisible()
  await waitFor(() => expect(intersect).not.toBeNull())
  await act(async () => { intersect?.() })
  expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao carregar mais.')
  fireEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('link', { name: /Ultima Teste/ })).toBeVisible()
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 2, 10)
  expect(screen.getAllByRole('link', { name: /Teste/ })).toHaveLength(11)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

/** A server with `total` pending applications, answering any page and page size. */
const server = (total: number) => {
  const all = Array.from({ length: total }, (_, index) => card(`a${index}`, `Pessoa${index}`))
  return (_status: string, current: number, perPage = 10) => Promise.resolve(page(all.slice((current - 1) * perPage, current * perPage), current, Math.ceil(total / perPage), total))
}
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

test('with more than 100 applications on screen, the refresh asks for all of them in batches of 100', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.listApplications).mockImplementation(server(115))
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('link', { name: /Pessoa0 Teste/ })).toBeVisible()
  for (let loaded = 20; loaded <= 110; loaded += 10) {
    await vi.waitFor(() => expect(intersect).not.toBeNull())
    await act(async () => { intersect?.() })
    // By text: a role query over this many cards recomputes every style and took most of the test's time. The links are
    // checked by role at the end.
    await waitFor(() => expect(screen.getAllByText(/^Pessoa\d+ Teste$/)).toHaveLength(loaded))
  }
  vi.mocked(api.listApplications).mockClear()
  await nextRefresh()
  await waitFor(() => expect(api.listApplications).toHaveBeenCalledTimes(2))
  expect(api.listApplications).toHaveBeenCalledWith('pending', 1, 100)
  expect(api.listApplications).toHaveBeenCalledWith('pending', 2, 100)
  await act(async () => {})
  expect(screen.getAllByRole('link', { name: /Teste/ })).toHaveLength(110)
  expect(screen.getByRole('link', { name: /Pessoa109 Teste/ })).toBeVisible()
  // Eleven pages of cards can take longer than the default 5s on a slow, busy machine.
}, 20_000)

test('a refresh that started before the next page arrived does not take that page away', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const answer = server(30)
  const refresh = deferred<Page>()
  vi.mocked(api.listApplications).mockImplementationOnce(answer).mockReturnValueOnce(refresh.promise).mockImplementation(answer)
  render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('link', { name: /Pessoa0 Teste/ })).toBeVisible()
  await nextRefresh()
  await waitFor(() => expect(api.listApplications).toHaveBeenCalledTimes(2))
  await vi.waitFor(() => expect(intersect).not.toBeNull())
  await act(async () => { intersect?.() })
  expect(await screen.findByRole('link', { name: /Pessoa19 Teste/ })).toBeVisible()
  await act(async () => { refresh.resolve(await answer('pending', 1, 10)) })
  expect(screen.getAllByRole('link', { name: /Teste/ })).toHaveLength(20)
})

test('a refresh that started before the notes were saved does not bring back the old notes', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const refresh = deferred<Detail>()
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail).mockReturnValueOnce(refresh.promise)
  vi.mocked(api.saveNotes).mockResolvedValue({ ...detail, revision: 4, admin_notes: 'minha nota' })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  const notes = await screen.findByRole('textbox', { name: 'observações internas' })
  fireEvent.change(notes, { target: { value: 'minha nota' } })
  await nextRefresh()
  await waitFor(() => expect(api.getApplication).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('button', { name: 'salvar observações' }))
  await waitFor(() => expect(api.saveNotes).toHaveBeenCalledWith('candidate', 3, 'minha nota'))
  await waitFor(() => expect(screen.getByRole('button', { name: 'salvar observações' })).toBeDisabled())
  await act(async () => { refresh.resolve(detail) })
  expect(screen.getByRole('textbox', { name: 'observações internas' })).toHaveValue('minha nota')
})

test('nothing refreshes while the page is hidden, and a failed refresh keeps the list', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  try {
    vi.mocked(api.listApplications).mockResolvedValueOnce(page([card('a1', 'Ana')], 1, 1, 1)).mockRejectedValueOnce(new ApiError('Falha.', 503))
    render(<AdminApplications user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
    expect(await screen.findByRole('link', { name: /Ana Teste/ })).toBeVisible()
    await nextRefresh()
    expect(api.listApplications).toHaveBeenCalledOnce()
    visibility.mockReturnValue('visible')
    await nextRefresh()
    await waitFor(() => expect(api.listApplications).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('link', { name: /Ana Teste/ })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  } finally {
    visibility.mockRestore()
  }
})

test('an application that fails to load says why and loads again on request', async () => {
  // A 404 is not a failure to retry: it has its own page (AdminApplications.test.tsx).
  vi.mocked(api.getApplication).mockRejectedValueOnce(new ApiError('Servidor ocupado.', 503)).mockResolvedValueOnce(detail)
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Servidor ocupado.')
  fireEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  expect(await screen.findByRole('button', { name: 'aprovar' })).toBeVisible()
})

test('notes that fail to save show the error, and trying again reloads the application', async () => {
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail).mockResolvedValueOnce({ ...detail, admin_notes: 'nota de outro admin', revision: 4 })
  vi.mocked(api.saveNotes).mockRejectedValue(new ApiError('Servidor ocupado.', 503))
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  fireEvent.change(await screen.findByRole('textbox', { name: 'observações internas' }), { target: { value: 'minha nota' } })
  fireEvent.click(screen.getByRole('button', { name: 'salvar observações' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Servidor ocupado.')
  fireEvent.click(screen.getByRole('button', { name: 'tentar novamente' }))
  await waitFor(() => expect(api.getApplication).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
})

test('the record names the restarts, the limit, a new application and unknown events', async () => {
  vi.mocked(api.getApplication).mockResolvedValueOnce({ ...detail, events: [
    { type: 'abandoned', step: null, occurred_at: '2026-11-28T06:41:00-03:00', actor_name: null },
    { type: 'rate_limited', step: null, occurred_at: '2026-11-28T06:42:00-03:00', actor_name: null },
    { type: 'reapplication', step: null, occurred_at: '2026-11-28T06:42:30-03:00', actor_name: null },
    { type: 'imported', step: null, occurred_at: '2026-11-28T06:43:00-03:00', actor_name: null },
  ] })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  const record = await screen.findByRole('region', { name: 'registro' })
  for (const text of ['recomeçou com o mesmo e-mail antes de confirmar o código', 'pedido de código recusado pelo limite de tentativas', 'começou uma nova candidatura depois da recusa']) {
    expect(within(record).getByText(text)).toBeVisible()
  }
  expect([...record.querySelectorAll('.commit-badge')].map(badge => badge.textContent)).toEqual(expect.arrayContaining(['recomeço', 'limite', 'nova candidatura', 'imported']))
  // An event the screen does not know yet shows its raw type instead of disappearing.
  expect(within(record).getAllByText('imported')).toHaveLength(2)
})

test('the record lists the lifecycle events and is never empty', async () => {
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail)
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  const record = await screen.findByRole('region', { name: 'registro' })
  expect([...record.querySelectorAll('.commit-badge')].map(badge => badge.textContent)).toEqual(['início', 'e-mail', 'envio', 'notas'])
  expect(within(record).getByText('observações internas atualizadas por Luciano')).toBeVisible()
  cleanup()
  // Without events or acceptances (older data), the creation date still shows.
  vi.mocked(api.getApplication).mockResolvedValueOnce({ ...detail, status: 'rate_limited' as Detail['status'], events: [], consents: [], email_verified_at: null, submitted_at: null })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  const fallback = await screen.findByRole('region', { name: 'registro' })
  expect(within(fallback).getByText('informou o e-mail e pediu o código de confirmação')).toBeVisible()
})

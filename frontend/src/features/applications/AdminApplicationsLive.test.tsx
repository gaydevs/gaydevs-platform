// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { AdminApplications } from './AdminApplications'
import * as api from './api'
import { emptyFields } from './presentation'
import type { Detail, Page, Summary } from './api'
import { ADMIN_REFRESH_INTERVAL_MS } from './useAdminApplications'

vi.mock('./api', () => ({ listApplications: vi.fn(), getApplication: vi.fn(), saveNotes: vi.fn(), decideApplication: vi.fn() }))
const admin = { id: 'admin', name: 'Admin', member_type: 'admin' }
const card = (id: string, name: string): Summary => ({ id, first_name: name, last_name: 'Teste', status: 'pending', submitted_at: new Date(Date.now() - 3_600_000).toISOString() })
const counts = (pending: number) => ({ pending, draft: 0, approved: 0, rejected: 0, others: 0 })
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
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
  expect(await screen.findByRole('link', { name: /Bruno Teste/ })).toBeVisible()
  // One request for everything on screen (at least one page).
  expect(api.listApplications).toHaveBeenLastCalledWith('pending', 1, 10)
  expect(screen.getByRole('tab', { name: 'pendentes 2' })).toBeVisible()
  expect(screen.getByRole('tab', { name: 'aprovadas 1' })).toBeVisible()
})

test('the application refreshes on its own: a decision by another admin shows up', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.mocked(api.getApplication).mockResolvedValueOnce(detail)
    .mockResolvedValueOnce({ ...detail, status: 'approved', reviewed_at: '2026-11-30T10:00:00-03:00', reviewed_by_name: 'Outro Admin', events: [...detail.events!, { type: 'approved', step: null, occurred_at: '2026-11-30T10:00:00-03:00', actor_name: 'Outro Admin' }] })
  render(<AdminApplications id="candidate" user={admin} restoring={false} base="/applicants" onNavigate={vi.fn()} onLogin={vi.fn()} />)
  expect(await screen.findByRole('button', { name: 'aprovar' })).toBeVisible()
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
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
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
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
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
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
  await act(async () => { vi.advanceTimersByTime(ADMIN_REFRESH_INTERVAL_MS) })
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'observações internas' })).toHaveValue('nota de outro admin'))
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

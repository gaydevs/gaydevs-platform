// @vitest-environment jsdom
// Regression: a session that ends while the page is open (logout in another tab, a candidacy confirmed in the same
// browser, expiry) must lead to the login over the section skeleton, never to a bare "Não autenticado.".
// The whole app runs with its real session and API code; only the server answers are faked.
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'

const admin = { id: 'admin', name: 'Admin', member_type: 'admin' }
let signedIn = true
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  signedIn = true
  window.history.replaceState(null, '', '/gaydevs/platform/')
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string) => {
    const path = new URL(String(input), window.location.href).pathname.replace(/^.*\/api\//, '')
    if (!signedIn) return json({ message: 'Não autenticado.' }, 401)
    if (path === 'auth/session') return json({ user: admin })
    if (path === 'polls') return json({ polls: [], next_cursor: null, has_more: false, synced_at: '2026-11-30T12:00:00Z' })
    if (path === 'applications') return json({ data: [], current_page: 1, last_page: 1, total: 0, status: 'pending', counts: { pending: 0, draft: 0, approved: 0, rejected: 0, others: 0 } })
    return json({}, 404)
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

test.each([
  ['candidaturas', 'applicants', '/gdevs/applicants'],
  ['enquetes', 'polls', '/gdevs/polls'],
])('opening %s after the session ended shows the login over the section skeleton, and closing it goes home', async (item, path, wordmark) => {
  const ui = userEvent.setup()
  render(<App />)
  await screen.findByRole('button', { name: 'abrir menu' })

  signedIn = false
  await ui.click(screen.getByRole('button', { name: 'abrir menu' }))
  await ui.click(screen.getByRole('link', { name: item }))

  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByRole('heading', { name: 'entrar sem senha' })).toBeInTheDocument()
  expect(window.location.pathname).toBe(`/gaydevs/platform/${path}`)
  const main = screen.getByRole('main')
  expect(main).toHaveTextContent(wordmark)
  expect(main.querySelector('[aria-busy="true"]')).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('Não autenticado')
  // The header knows too.
  expect(screen.queryByRole('button', { name: 'abrir menu' })).not.toBeInTheDocument()

  await ui.click(within(dialog).getByRole('button', { name: /fechar/i }))
  // The home page, with no login on top.
  await waitFor(() => expect(['/gaydevs/platform', '/gaydevs/platform/']).toContain(window.location.pathname))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(document.querySelector('.hero')).toBeInTheDocument()
})

test.each([
  ['applicants', '/gdevs/applicants'],
  ['polls', '/gdevs/polls'],
])('a visitor opening /%s directly gets the same login over the skeleton', async (path, wordmark) => {
  signedIn = false
  window.history.replaceState(null, '', `/gaydevs/platform/${path}`)
  render(<App />)

  expect(await screen.findByRole('dialog')).toBeVisible()
  expect(screen.getByRole('main')).toHaveTextContent(wordmark)
  expect(screen.getByRole('main').querySelector('[aria-busy="true"]')).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('Não autenticado')
})

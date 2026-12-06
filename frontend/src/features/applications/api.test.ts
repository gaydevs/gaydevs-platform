// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApiError } from '../auth/api'
import * as api from './api'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const csrfCookie = (url: unknown) => String(url).includes('sanctum/csrf-cookie')
let fetchMock: ReturnType<typeof vi.fn>
/** Calls to the API itself, without the CSRF cookie requests. */
const calls = () => fetchMock.mock.calls.filter(([url]) => !csrfCookie(url)).map(([url, init]) => {
  const address = new URL(String(url))
  const options = init as RequestInit
  return { path: address.pathname.replace(/^.*\/api\//, '') + address.search, method: options.method ?? 'GET', body: options.body === undefined ? undefined : JSON.parse(String(options.body)), headers: new Headers(options.headers) }
})

beforeEach(() => {
  fetchMock = vi.fn(async (url: unknown) => csrfCookie(url) ? new Response(null, { status: 204 }) : json({ status: 'draft' }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllGlobals(); document.cookie = 'XSRF-TOKEN=; Max-Age=0' })

test('reads the configuration, the texts and the session without asking for the CSRF cookie', async () => {
  await api.getConfig()
  await api.getTerms()
  await api.getCandidate()
  expect(calls().map(call => `${call.method} ${call.path}`)).toEqual(['GET applications/config', 'GET applications/terms', 'GET applications/session'])
  expect(fetchMock.mock.calls.some(([url]) => csrfCookie(url))).toBe(false)
})

test('without a candidate session the page gets no session; other failures still reach it', async () => {
  fetchMock.mockResolvedValueOnce(json({ message: 'Não autenticado.' }, 401))
  await expect(api.getCandidate()).resolves.toBeNull()
  fetchMock.mockResolvedValueOnce(json({ message: 'Erro interno.' }, 500))
  await expect(api.getCandidate()).rejects.toMatchObject({ status: 500 })
  fetchMock.mockResolvedValueOnce(json({ message: 'Erro interno.' }, 500))
  await expect(api.getCandidate()).rejects.toBeInstanceOf(ApiError)
})

const entry = { personal_data: 'v1', community: 'proposal-v2' }
const changes: [string, () => Promise<unknown>, string, string, object][] = [
  ['issueCode', () => api.issueCode('test@example.test', 'token', entry), 'POST', 'applications/otp', { email: 'test@example.test', turnstile_token: 'token', consents: entry }],
  ['startApplication', () => api.startApplication('test@example.test', entry, { community: 'proposal-v2' }, { community: 51 }), 'POST', 'applications/start', { email: 'test@example.test', consents: entry, opened_documents: { community: 'proposal-v2' }, scrolled_documents: { community: 51 } }],
  ['verifyCode', () => api.verifyCode('otp', '123456', entry, {}, {}), 'POST', 'applications/verify', { otp_request_id: 'otp', code: '123456', consents: entry, opened_documents: {}, scrolled_documents: {} }],
  ['saveStep', () => api.saveStep('origin', { revision: 2, referral_source: 'grindr' }), 'PATCH', 'applications/steps/origin', { revision: 2, referral_source: 'grindr' }],
  ['submitApplication', () => api.submitApplication(5), 'POST', 'applications/submit', { revision: 5 }],
  ['exitCandidate', () => api.exitCandidate(), 'POST', 'applications/logout', {}],
  ['saveNotes', () => api.saveNotes('a/b', 3, 'nota'), 'PATCH', 'applications/a%2Fb/notes', { revision: 3, admin_notes: 'nota' }],
  ['decideApplication', () => api.decideApplication('candidate', 'reject'), 'POST', 'applications/candidate/reject', {}],
  ['markOnboardingSeen', () => api.markOnboardingSeen(), 'POST', 'me/onboarding/seen', {}],
]
test.each(changes)('%s asks for the CSRF cookie and sends the token with its body', async (_name, send, method, path, body) => {
  document.cookie = 'XSRF-TOKEN=token%2Bseguro'
  await send()
  expect(csrfCookie(fetchMock.mock.calls[0][0])).toBe(true)
  const [call] = calls()
  expect(call).toMatchObject({ method, path, body })
  expect(call.headers.get('X-XSRF-TOKEN')).toBe('token+seguro')
  expect(call.headers.get('Content-Type')).toBe('application/json')
})

test('the admin list and detail build their addresses', async () => {
  await api.listApplications('draft', 2)
  await api.listApplications('pending', 1, 10)
  await api.getApplication('a/b')
  expect(calls().map(call => call.path)).toEqual(['applications?status=draft&page=2', 'applications?status=pending&page=1&per_page=10', 'applications/a%2Fb'])
})

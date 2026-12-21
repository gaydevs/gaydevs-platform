// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { changeMemberStatus, getMember, listMembers, newEventKey, type AdminMember } from './membersApi'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const user: AdminMember = { id: 'u 1', name: 'Ana', status: 'active', member_type: 'member', row_version: 4 }
let fetchMock: ReturnType<typeof vi.fn>
const apiCalls = () => fetchMock.mock.calls.filter(([url]) => !String(url).includes('sanctum/csrf-cookie')).map(([url, init]) => ({ url: new URL(String(url)), init: init as RequestInit }))

beforeEach(() => {
  document.cookie = 'XSRF-TOKEN=token'
  fetchMock = vi.fn(async (url: unknown) => String(url).includes('sanctum/csrf-cookie') ? new Response(null, { status: 204 }) : json({ data: [user], user, history: [] }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllGlobals(); document.cookie = 'XSRF-TOKEN=; Max-Age=0' })

test('lists and reads members without caching and without the CSRF cookie', async () => {
  await expect(listMembers()).resolves.toEqual([user])
  await getMember('u 1')
  const [list, one] = apiCalls()
  expect(list.url.pathname.endsWith('/admin/users')).toBe(true)
  expect(one.url.pathname.endsWith('/admin/users/u%201')).toBe(true)
  expect([list.init.cache, one.init.cache]).toEqual(['no-store', 'no-store'])
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('sanctum/csrf-cookie'))).toBe(false)
})

test('changing the status sends the version on screen, the event key and the trimmed reason, with CSRF', async () => {
  await changeMemberStatus(user, 'inactive', 'key-1', '  pediu para sair ')
  const [call] = apiCalls()
  expect(call.init.method).toBe('PATCH')
  expect(JSON.parse(String(call.init.body))).toEqual({ changes: { status: 'inactive' }, expected_version: 4, event_key: 'key-1', reason: 'pediu para sair' })
  expect(new Headers(call.init.headers).get('X-XSRF-TOKEN')).toBe('token')
})

test('a blank reason is left out, and the author is never sent', async () => {
  await changeMemberStatus(user, 'active', 'key-2', '   ')
  const body = JSON.parse(String(apiCalls()[0].init.body))
  expect(body).not.toHaveProperty('reason')
  expect(body).not.toHaveProperty('actor_user_id')
})

test('every action gets its own event key', () => {
  expect(newEventKey()).not.toBe(newEventKey())
})
